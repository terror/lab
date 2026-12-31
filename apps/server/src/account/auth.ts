import { drizzleAdapter } from '@better-auth/drizzle-adapter';
import { schema } from '@lab/db';
import { userDocs } from '@lab/harness';
import { betterAuth } from 'better-auth';
import { APIError, createAuthMiddleware } from 'better-auth/api';
import { symmetricEncrypt } from 'better-auth/crypto';
import { and, eq, ne } from 'drizzle-orm';
import { defineMiddleware } from 'hono/handler';
import { HTTPException } from 'hono/http-exception';

import { db } from '../core/db';
import { report } from '../core/report';
import { type Identity, isAdmin } from '../core/standing';
import { changeUserDoc } from '../core/user-docs';
import { env } from '../env';
import { access, accountAccess, refusals, unfinished } from './access';
import { agentApproval, agentSignIn } from './agent-sign-in';
import { handoff } from './handoff';
import { saveMember } from './memberships';
import { passwords } from './passwords';

export async function allowed(user: Identity & { id: string }) {
  return (await accountAccess(user)) === 'active';
}

const origin = new URL(env.LAB_ORIGIN).origin;

export const clearSiteData = ['clear-site-data', '"cache"'] as const;

const safeMethods = new Set(['GET', 'HEAD', 'OPTIONS']);

function fromElsewhere(request: Request) {
  if (safeMethods.has(request.method)) {
    return false;
  }

  const site = request.headers.get('sec-fetch-site');

  const sender = request.headers.get('origin');

  return (
    (site !== null && site !== 'same-origin') ||
    (sender !== null && sender !== origin)
  );
}

async function admit(userId: string) {
  const [user] = await db
    .select()
    .from(schema.user)
    .where(eq(schema.user.id, userId));

  const current = await access(user ?? {});

  if (user && current === 'active') {
    await saveMember(user);
  }

  return current;
}

const GREET_WAIT_MS = 3000;

async function isFirst(userId: string) {
  const others = await db
    .select({ id: schema.user.id })
    .from(schema.user)
    .where(ne(schema.user.id, userId))
    .limit(1);

  return others.length === 0;
}

async function greet(user: { email: string; id: string }) {
  const admin = isAdmin(user);

  if (admin && !(await isFirst(user.id))) {
    return;
  }

  await changeUserDoc(userDocs.preferences, user.id, (doc) => {
    doc.welcome = admin ? 'setup' : 'waiting';
  });
}

export const auth = betterAuth({
  account: { encryptOAuthTokens: true },
  advanced: { ipAddress: { ipAddressHeaders: [env.LAB_ADDRESS_HEADER] } },
  baseURL: env.LAB_ORIGIN,
  basePath: '/api/auth',
  database: drizzleAdapter(db, { provider: 'pg', schema }),
  databaseHooks: {
    session: {
      create: {
        before: async ({ userId }) => {
          const current = await admit(userId).catch(unfinished);

          if (current !== 'active') {
            throw new APIError('FORBIDDEN', {
              message: refusals[current].errorDescription,
            });
          }
        },
      },
    },
    user: {
      create: {
        after: async (user) => {
          await Promise.race([
            greet(user).catch(report),
            Bun.sleep(GREET_WAIT_MS),
          ]);
        },
      },
    },
  },
  disabledPaths: [
    '/change-password',
    '/get-access-token',
    '/link-social',
    '/refresh-token',
    '/request-password-reset',
    '/reset-password',
    '/revoke-other-sessions',
    '/revoke-sessions',
    '/sign-up/email',
    '/unlink-account',
    '/update-user',
    '/verify-password',
  ],
  emailAndPassword: { disableSignUp: true, enabled: true },
  hooks: {
    after: createAuthMiddleware(async (ctx) => {
      if (ctx.path === '/sign-out') {
        ctx.setHeader(...clearSiteData);
      }
    }),
  },
  plugins: [agentSignIn(), agentApproval(), handoff(), passwords()],
  secret: env.BETTER_AUTH_SECRET,
  socialProviders:
    env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET
      ? {
          google: {
            clientId: env.GOOGLE_CLIENT_ID,
            clientSecret: env.GOOGLE_CLIENT_SECRET,
          },
        }
      : {},
  user: {
    validateUserInfo: async ({ user }) => {
      const current = await access(user);

      return current === 'active' ? undefined : refusals[current];
    },
  },
});

export type User = typeof auth.$Infer.Session.user;

function plaintext(token: string | null): token is string {
  return token !== null && !/^\$ba\$|^(?:[0-9a-f]{2})+$/i.test(token);
}

export async function sealOAuthTokens() {
  const { secretConfig } = await auth.$context;

  const table = schema.account;

  const rows = await db
    .select({
      accessToken: table.accessToken,
      id: table.id,
      refreshToken: table.refreshToken,
    })
    .from(table);

  for (const row of rows) {
    for (const column of ['accessToken', 'refreshToken'] as const) {
      const token = row[column];

      if (plaintext(token)) {
        await db
          .update(table)
          .set({
            [column]: await symmetricEncrypt({
              data: token,
              key: secretConfig,
            }),
          })
          .where(and(eq(table.id, row.id), eq(table[column], token)));
      }
    }
  }
}

export const requireAdmin = defineMiddleware<{ Variables: { user: User } }>(
  async (c, next) => {
    if (!isAdmin(c.get('user'))) {
      throw new HTTPException(403, { message: 'Only the admin can do this' });
    }

    await next();
  }
);

export async function requireAccess(user: Identity & { id: string }) {
  const current = await accountAccess(user);

  if (current !== 'active') {
    throw new HTTPException(403, {
      message: refusals[current].errorDescription,
    });
  }
}

const acting = new WeakMap<Request, User>();

// Lets Lab send itself a request for someone it already knows is signed in.
// Only a request made here can be in the map, never one from outside.
export function actAs(user: User, request: Request) {
  acting.set(request, user);

  return request;
}

export const requireUser = defineMiddleware<{
  Variables: { sessionId: string; user: User };
}>(async (c, next) => {
  if (fromElsewhere(c.req.raw)) {
    throw new HTTPException(403, {
      message: 'This request came from another site',
    });
  }

  const known = acting.get(c.req.raw);

  if (known) {
    await requireAccess(known);

    c.set('sessionId', '');
    c.set('user', known);

    await next();
    return;
  }

  const session = await auth.api.getSession({ headers: c.req.raw.headers });

  if (!session) {
    throw new HTTPException(401, { message: 'Sign in to use Lab' });
  }

  await requireAccess(session.user);

  c.set('sessionId', session.session.id);
  c.set('user', session.user);

  await next();
});
