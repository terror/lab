import { schema } from '@lab/db';
import { errorMessage } from '@lab/harness';
import {
  type OAuthClientProvider,
  discoverOAuthServerInfo,
  parseErrorResponse,
} from '@modelcontextprotocol/sdk/client/auth.js';
import {
  type OAuthClientInformationMixed,
  OAuthClientInformationFullSchema,
  OAuthClientInformationSchema,
  type OAuthTokens,
  OAuthTokensSchema,
} from '@modelcontextprotocol/sdk/shared/auth.js';
import { eq } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';

import type { Fetch } from '../core/addresses';
import { openSecret, sealSecret } from '../core/credentials';
import { type Transaction, db } from '../core/db';
import { policy } from '../core/policy';
import { env } from '../env';
import { connectorService } from './services';

const table = schema.connectorAuth;

const REFRESH_TIMEOUT = 15_000;

const SHARED_REFRESH_MS = 10_000;

const refreshes = new Map<string, ReturnType<typeof sendRefresh>>();

const refused = new Map<number, string>();

type Credential =
  | { apiKey: string; kind: 'key' }
  | { kind: 'oauth'; tokens: OAuthTokens };

export const SIGN_IN_PLACES = ['settings', 'welcome'] as const;

export type SignInPlace = (typeof SIGN_IN_PLACES)[number];

type AuthState = {
  client?: OAuthClientInformationMixed;
  credential?: Credential;
  pending?: { from?: SignInPlace; nonce: string; verifier: string };
};

const stateSchema = z.object({
  apiKey: z.string().optional(),
  client: OAuthClientInformationFullSchema.or(OAuthClientInformationSchema)
    .optional()
    .catch(undefined),
  from: z.enum(SIGN_IN_PLACES).optional().catch(undefined),
  nonce: z.string().optional(),
  tokens: OAuthTokensSchema.optional().catch(undefined),
  verifier: z.string().optional(),
});

function credentialOf({
  apiKey,
  tokens,
}: z.infer<typeof stateSchema>): Credential | undefined {
  if (apiKey) {
    return { apiKey, kind: 'key' };
  }

  return tokens && { kind: 'oauth', tokens };
}

type Target = Pick<typeof schema.connector.$inferSelect, 'id' | 'url'>;

export const redirectUrl = new URL('/api/connectors/callback', env.LAB_ORIGIN)
  .href;

export const clientMetadataUrl = new URL(
  '/api/connectors/client-metadata.json',
  env.LAB_ORIGIN
).href;

export const clientMetadata = {
  client_name: 'Lab',
  grant_types: ['authorization_code', 'refresh_token'],
  redirect_uris: [redirectUrl],
  response_types: ['code'],
  token_endpoint_auth_method: 'none',
};

function opened(
  connectorId: number,
  row: { state: string } | undefined
): AuthState {
  const saved =
    row &&
    stateSchema.safeParse(openSecret(row.state, `connector:${connectorId}`))
      .data;

  if (!saved) {
    return {};
  }

  const { client, from, nonce, verifier } = saved;

  return {
    client,
    credential: credentialOf(saved),
    pending: nonce && verifier ? { from, nonce, verifier } : undefined,
  };
}

async function load(connectorId: number): Promise<AuthState> {
  const [row] = await db
    .select({ state: table.state })
    .from(table)
    .where(eq(table.connectorId, connectorId));

  return opened(connectorId, row);
}

async function change(
  connectorId: number,
  next: (current: AuthState) => AuthState,
  within: Transaction | typeof db = db
) {
  await within.transaction(async (tx) => {
    await tx
      .select({ id: schema.connector.id })
      .from(schema.connector)
      .where(eq(schema.connector.id, connectorId))
      .for('update');

    const [row] = await tx
      .select({ state: table.state })
      .from(table)
      .where(eq(table.connectorId, connectorId));

    const { client, credential, pending } = next(opened(connectorId, row));

    const state = sealSecret(
      { client, ...credential, ...pending },
      `connector:${connectorId}`
    );

    await tx
      .insert(table)
      .values({ connectorId, state })
      .onConflictDoUpdate({ set: { state }, target: table.connectorId });
  });
}

function keyOf({ credential }: AuthState) {
  return credential?.kind === 'key' ? credential.apiKey : undefined;
}

function tokensOf({ credential }: AuthState) {
  return credential?.kind === 'oauth' ? credential.tokens : undefined;
}

export function sealedKey(connectorId: number, state: string | null) {
  return state === null ? undefined : keyOf(opened(connectorId, { state }));
}

export async function connectorKey(connectorId: number) {
  return keyOf(await load(connectorId));
}

export function saveKey(
  connectorId: number,
  apiKey: string,
  within?: Transaction
) {
  return change(
    connectorId,
    (current) => ({ ...current, credential: { apiKey, kind: 'key' } }),
    within
  );
}

async function clientInformation({ id, url }: Target) {
  const service = connectorService(url);

  if (service) {
    return {
      ...clientMetadata,
      client_id: service.clientId,
      client_secret: service.clientSecret,
      issuer: service.issuer,
      token_endpoint_auth_method: 'client_secret_post',
    };
  }

  return (await load(id)).client;
}

export async function connectorIssuer(connector: Target) {
  return (await clientInformation(connector))?.issuer;
}

export async function signInScope(serverUrl: string, fetchFn: Fetch) {
  const { authorizationServerMetadata, resourceMetadata } =
    await discoverOAuthServerInfo(serverUrl, { fetchFn });

  const scopes = resourceMetadata?.scopes_supported ?? [];

  const renewable =
    authorizationServerMetadata?.scopes_supported?.includes('offline_access');

  return renewable && scopes.length > 0
    ? [...new Set([...scopes, 'offline_access'])].join(' ')
    : undefined;
}

export function stateConnector(state: string) {
  const id = Number(state.split('.')[0]);

  return Number.isInteger(id) && id > 0 ? id : undefined;
}

export async function checkState(connectorId: number, state: string) {
  const { pending } = await load(connectorId);

  return pending !== undefined && state === `${connectorId}.${pending.nonce}`;
}

export async function signInPlace(connectorId: number): Promise<SignInPlace> {
  const { pending } = await load(connectorId);

  return pending?.from ?? 'settings';
}

export async function finishAuthorization(connectorId: number) {
  await change(connectorId, (current) => ({ ...current, pending: undefined }));
}

async function sendRefresh(
  connectorId: number,
  token: string,
  send: () => Promise<Response>
) {
  const forget = () => refreshes.delete(`${connectorId}:${token}`);

  const failed = (reason: string) => {
    forget();

    console.error(
      `Connector ${connectorId} couldn’t renew its sign-in: ${reason}`
    );
  };

  try {
    const response = await send();

    const body = await response.text();

    if (response.ok) {
      setTimeout(forget, SHARED_REFRESH_MS).unref();
    } else {
      const { errorCode } = await parseErrorResponse(body);

      if (errorCode === 'invalid_grant') {
        refused.set(connectorId, token);
      }

      failed(`${response.status} ${errorCode}`);
    }

    return { body, headers: [...response.headers], status: response.status };
  } catch (error) {
    failed(errorMessage(error));

    throw error;
  }
}

export async function connectorFetch({
  id,
  ownerId,
}: Pick<
  typeof schema.connector.$inferSelect,
  'id' | 'ownerId'
>): Promise<Fetch> {
  const { fetch } = await policy(ownerId);

  return async (url, init) => {
    const token =
      init?.body instanceof URLSearchParams && init.body.get('refresh_token');

    if (!token) {
      return fetch(url, init);
    }

    const key = `${id}:${token}`;

    const refresh =
      refreshes.get(key) ??
      sendRefresh(id, token, () =>
        fetch(url, { ...init, signal: AbortSignal.timeout(REFRESH_TIMEOUT) })
      );

    refreshes.set(key, refresh);

    const { body, headers, status } = await refresh;

    return new Response(body, { headers, status });
  };
}

function renewalRefused(connectorId: number, current: AuthState) {
  const token = tokensOf(current)?.refresh_token;

  return token !== undefined && refused.get(connectorId) === token;
}

export function connectorAuth(
  connector: Target,
  onRedirect?: (url: URL) => void,
  from?: SignInPlace
): OAuthClientProvider {
  const { id: connectorId, url } = connector;

  const interactive = onRedirect !== undefined;

  const nonce = randomUUID();

  return {
    clientInformation: () => clientInformation(connector),
    clientMetadata,
    ...(new URL(env.LAB_ORIGIN).protocol === 'https:' && { clientMetadataUrl }),
    codeVerifier: async () => {
      const { pending } = await load(connectorId);

      if (!pending) {
        throw new Error('Start signing in to this connector again.');
      }

      return pending.verifier;
    },
    invalidateCredentials: async (scope) => {
      const cleared: Record<typeof scope, (current: AuthState) => AuthState> = {
        all: ({ credential }) => ({
          credential: credential?.kind === 'key' ? credential : undefined,
        }),
        client: (current) => ({ ...current, client: undefined }),
        discovery: (current) => current,
        tokens: (current) =>
          renewalRefused(connectorId, current)
            ? { ...current, credential: undefined }
            : current,
        verifier: (current) => ({ ...current, pending: undefined }),
      };

      await change(connectorId, cleared[scope]);
    },
    redirectToAuthorization: (target) => {
      const parameters = connectorService(url)?.parameters ?? {};

      for (const [name, value] of Object.entries(parameters)) {
        target.searchParams.set(name, value);
      }

      onRedirect?.(target);
    },
    redirectUrl,
    saveClientInformation: (client) =>
      change(connectorId, (current) => ({ ...current, client })),
    saveCodeVerifier: async (verifier) => {
      if (interactive) {
        await change(connectorId, (current) => ({
          ...current,
          pending: { from, nonce, verifier },
        }));
      }
    },
    saveTokens: (tokens) =>
      change(connectorId, (current) => ({
        ...current,
        credential: { kind: 'oauth', tokens },
      })),
    state: () => `${connectorId}.${nonce}`,
    tokens: async () =>
      interactive ? undefined : tokensOf(await load(connectorId)),
  };
}

export function renewalAuth(connector: Target): OAuthClientProvider {
  const provider = connectorAuth(connector);

  return {
    ...provider,
    invalidateCredentials: async (scope) => {
      if (scope !== 'all') {
        await provider.invalidateCredentials?.(scope);
      }
    },
  };
}
