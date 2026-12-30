import { schema } from '@lab/db';
import { errorMessage } from '@lab/harness';
import {
  type OAuthClientProvider,
  discoverOAuthServerInfo,
  parseErrorResponse,
} from '@modelcontextprotocol/sdk/client/auth.js';
import {
  OAuthClientInformationFullSchema,
  OAuthClientInformationSchema,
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

const SHARED_REFRESH_MS = 10_000;

const refreshes = new Map<string, ReturnType<typeof sendRefresh>>();

const stateSchema = z.object({
  apiKey: z.string().optional(),
  client: z.unknown().optional(),
  nonce: z.string().optional(),
  tokens: z.unknown().optional(),
  verifier: z.string().optional(),
});

type AuthState = z.infer<typeof stateSchema>;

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
  return (
    (row &&
      stateSchema.safeParse(openSecret(row.state, `connector:${connectorId}`))
        .data) ??
    {}
  );
}

async function load(connectorId: number): Promise<AuthState> {
  const [row] = await db
    .select({ state: table.state })
    .from(table)
    .where(eq(table.connectorId, connectorId));

  return opened(connectorId, row);
}

async function save(
  connectorId: number,
  change: AuthState,
  within: Transaction | typeof db = db
) {
  await within.transaction(async (tx) => {
    const [row] = await tx
      .select({ state: table.state })
      .from(table)
      .where(eq(table.connectorId, connectorId))
      .for('update');

    const current = opened(connectorId, row);

    const state = sealSecret(
      { ...current, ...change },
      `connector:${connectorId}`
    );

    await tx
      .insert(table)
      .values({ connectorId, state })
      .onConflictDoUpdate({ set: { state }, target: table.connectorId });
  });
}

export function sealedKey(connectorId: number, state: string | null) {
  return state === null ? undefined : opened(connectorId, { state }).apiKey;
}

export async function connectorKey(connectorId: number) {
  return (await load(connectorId)).apiKey;
}

export function saveKey(
  connectorId: number,
  apiKey: string,
  within?: Transaction
) {
  return save(connectorId, { apiKey }, within);
}

function client(value: unknown) {
  return (
    OAuthClientInformationFullSchema.safeParse(value).data ??
    OAuthClientInformationSchema.safeParse(value).data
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

  return client((await load(id)).client);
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
  const { nonce } = await load(connectorId);

  return nonce !== undefined && state === `${connectorId}.${nonce}`;
}

export async function finishAuthorization(connectorId: number) {
  await save(connectorId, { nonce: undefined, verifier: undefined });
}

async function sendRefresh(
  connectorId: number,
  key: string,
  send: () => Promise<Response>
) {
  const forget = () => refreshes.delete(key);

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
      refreshes.get(key) ?? sendRefresh(id, key, () => fetch(url, init));

    refreshes.set(key, refresh);

    const { body, headers, status } = await refresh;

    return new Response(body, { headers, status });
  };
}

export function connectorAuth(
  connector: Target,
  onRedirect?: (url: URL) => void
): OAuthClientProvider {
  const { id: connectorId, url } = connector;

  const interactive = onRedirect !== undefined;

  return {
    clientInformation: () => clientInformation(connector),
    clientMetadata,
    ...(new URL(env.LAB_ORIGIN).protocol === 'https:' && { clientMetadataUrl }),
    codeVerifier: async () => {
      const { verifier } = await load(connectorId);

      if (!verifier) {
        throw new Error('Start signing in to this connector again.');
      }

      return verifier;
    },
    invalidateCredentials: async (scope) => {
      const cleared: Record<typeof scope, AuthState> = {
        all: {
          client: undefined,
          nonce: undefined,
          tokens: undefined,
          verifier: undefined,
        },
        client: { client: undefined },
        discovery: {},
        tokens: { tokens: undefined },
        verifier: { verifier: undefined },
      };

      await save(connectorId, cleared[scope]);
    },
    redirectToAuthorization: (target) => {
      const parameters = connectorService(url)?.parameters ?? {};

      for (const [name, value] of Object.entries(parameters)) {
        target.searchParams.set(name, value);
      }

      onRedirect?.(target);
    },
    redirectUrl,
    saveClientInformation: (information) =>
      save(connectorId, { client: information }),
    saveCodeVerifier: async (verifier) => {
      if (interactive) {
        await save(connectorId, { verifier });
      }
    },
    saveTokens: (tokens) => save(connectorId, { tokens }),
    state: async () => {
      const nonce = randomUUID();

      if (interactive) {
        await save(connectorId, { nonce });
      }

      return `${connectorId}.${nonce}`;
    },
    tokens: async () =>
      interactive
        ? undefined
        : OAuthTokensSchema.safeParse((await load(connectorId)).tokens).data,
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
