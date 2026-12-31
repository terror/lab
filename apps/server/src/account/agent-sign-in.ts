import { mcp } from '@better-auth/mcp';
import { schema } from '@lab/db';
import type { BetterAuthPlugin } from 'better-auth';
import { APIError, createAuthMiddleware } from 'better-auth/api';
import { and, eq } from 'drizzle-orm';
import { createHash } from 'node:crypto';
import { z } from 'zod';

import { db } from '../core/db';
import { env } from '../env';

const {
  oauthAccessToken: access,
  oauthConsent: consent,
  oauthRefreshToken: refresh,
} = schema;

const { origin } = new URL(env.LAB_ORIGIN);

const SCOPE = 'offline_access';

export const resource = `${origin}/api/mcp`;

export const challenge = `Bearer resource_metadata="${origin}/.well-known/oauth-protected-resource/api/mcp", scope="${SCOPE}"`;

const loopback = new Set(['127.0.0.1', '[::1]', 'localhost']);

const handsBack = new Set([
  'cursor://anysphere.cursor-mcp/oauth/callback',
  'https://www.cursor.com/agents/mcp/oauth/callback',
]);

function reachesAgent(uri: string) {
  if (handsBack.has(uri)) {
    return true;
  }

  const { hostname, protocol } = new URL(uri);

  return protocol === 'http:' && loopback.has(hostname);
}

export function digest(token: string) {
  return createHash('sha256').update(token).digest('hex');
}

export function disconnectAgents(userId: string, id?: string) {
  const held = (table: typeof access | typeof consent | typeof refresh) =>
    and(
      eq(table.userId, userId),
      id === undefined ? undefined : eq(table.clientId, id)
    );

  return db.transaction(async (tx) => {
    const removed = await tx
      .delete(consent)
      .where(held(consent))
      .returning({ id: consent.id });

    await tx.delete(access).where(held(access));
    await tx.delete(refresh).where(held(refresh));

    return removed.length > 0;
  });
}

const issuedSchema = z.object({ access_token: z.string() });

async function approved(userId: string, id: string) {
  const rows = await db
    .select({ id: consent.id })
    .from(consent)
    .where(and(eq(consent.userId, userId), eq(consent.clientId, id)))
    .for('key share');

  return rows.length > 0;
}

export function agentApproval() {
  return {
    hooks: {
      after: [
        {
          handler: createAuthMiddleware(async (ctx) => {
            const issued = issuedSchema.safeParse(ctx.context.returned);

            if (!issued.success) {
              return;
            }

            const [holder] = await db
              .select({ id: access.clientId, userId: access.userId })
              .from(access)
              .where(eq(access.token, digest(issued.data.access_token)));

            if (holder?.userId) {
              if (await approved(holder.userId, holder.id)) {
                return;
              }

              await disconnectAgents(holder.userId, holder.id);
            }

            throw new APIError('BAD_REQUEST', {
              error: 'invalid_grant',
              error_description: 'This agent is no longer connected',
            });
          }),
          matcher: ({ path }) => path === '/oauth2/token',
        },
      ],
    },
    id: 'agent-approval',
  } satisfies BetterAuthPlugin;
}

export function askFirst(request: Request) {
  const url = new URL(request.url);

  if (!url.pathname.endsWith('/oauth2/authorize')) {
    return request;
  }

  url.searchParams.set('prompt', 'consent');

  return new Request(url.href, { headers: request.headers });
}

export function agentSignIn() {
  return mcp({
    allowDynamicClientRegistration: true,
    allowUnauthenticatedClientRegistration: true,
    clientPrivileges: () => false,
    clientRegistrationDefaultApplicationType: 'infer',
    consentPage: '/api/mcp/connect',
    disableJwtPlugin: true,
    loginPage: '/api/mcp/connect',
    resource,
    scopes: [SCOPE],
    storeTokens: { hash: async (token) => digest(token) },
    validateRedirectUri: (uri, _, registered) =>
      registered && reachesAgent(uri),
  });
}
