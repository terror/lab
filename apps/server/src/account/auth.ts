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
import {
  type Access,
  type Identity,
  type Seat,
  isAdmin,
} from '../core/standing';
import { changeUserDoc } from '../core/user-docs';
import { LEGACY_PATH_WORKSPACE } from '../core/workspaces';
import { env } from '../env';
import { access, refusals, seat, unfinished } from './access';
import { agentApproval, agentSignIn } from './agent-sign-in';
import { handoff } from './handoff';
import { enrol } from './memberships';
import { passwords } from './passwords';

export async function allowed(user: Identity & { id: string }) {
  return (await seat(user, LEGACY_PATH_WORKSPACE)).access === 'active';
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
    await enrol(user);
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

function onlyAdmin() {
  return new HTTPException(403, { message: 'Only the admin can do this' });
}

export const requireServerAdmin = defineMiddleware<{
  Variables: { user: User };
}>(async (c, next) => {
  if (!isAdmin(c.get('user'))) {
    throw onlyAdmin();
  }

  await next();
});

export const requireWorkspaceAdmin = defineMiddleware<{
  Variables: { seat: Seat };
}>(async (c, next) => {
  if (c.get('seat').role !== 'admin') {
    throw onlyAdmin();
  }

  await next();
});

export function refused(current: Exclude<Access, 'active'>) {
  return new HTTPException(403, {
    message: refusals[current].errorDescription,
  });
}

export async function requireAccess(user: Identity & { id: string }) {
  const { access: current } = await seat(user, LEGACY_PATH_WORKSPACE);

  if (current !== 'active') {
    throw refused(current);
  }
}

export async function signedIn(request: Request) {
  if (fromElsewhere(request)) {
    throw new HTTPException(403, {
      message: 'This request came from another site',
    });
  }

  const session = await auth.api.getSession({ headers: request.headers });

  if (!session) {
    throw new HTTPException(401, { message: 'Sign in to use Lab' });
  }

  return session;
}

export const requireUser = defineMiddleware<{
  Variables: { sessionId: string; user: User };
}>(async (c, next) => {
  const session = await signedIn(c.req.raw);

  await requireAccess(session.user);

  c.set('sessionId', session.session.id);
  c.set('user', session.user);

  await next();
});
