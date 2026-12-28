import { drizzleAdapter } from '@better-auth/drizzle-adapter';
import { expo } from '@better-auth/expo';
import { schema } from '@lab/db';
import { betterAuth } from 'better-auth';
import { APIError, createAuthMiddleware } from 'better-auth/api';
import { symmetricEncrypt } from 'better-auth/crypto';
import { and, eq } from 'drizzle-orm';
import { createMiddleware } from 'hono/factory';
import { HTTPException } from 'hono/http-exception';

import { db } from '../core/db';
import { env } from '../env';
import { agentSignIn } from '../mcp/sign-in';
import { handoff } from './handoff';

export function isAdmin({ email }: { email?: string | null }) {
  return email?.toLowerCase() === env.LAB_ADMIN_EMAIL.toLowerCase();
}

export function emailAllowed(email: string, patterns: readonly string[]) {
  const lower = email.toLowerCase();

  return patterns.some(
    (pattern) =>
      pattern === '*' ||
      pattern === lower ||
      (pattern.startsWith('*@') && lower.endsWith(pattern.slice(1)))
  );
}

type Access = 'active' | 'removed' | 'suspended' | 'uninvited';

type Identity = { email?: string | null; emailVerified?: boolean };

type Membership = Pick<
  typeof schema.workspaceMember.$inferSelect,
  'removedAt' | 'suspendedAt'
>;

export function standing(
  { email, emailVerified }: Identity,
  member: Membership | null | undefined
): Access {
  if (emailVerified !== true || typeof email !== 'string') {
    return 'uninvited';
  }

  if (isAdmin({ email })) {
    return 'active';
  }

  if (member?.removedAt) {
    return 'removed';
  }

  if (member?.suspendedAt) {
    return 'suspended';
  }

  return member || emailAllowed(email, env.LAB_ALLOWED_EMAILS)
    ? 'active'
    : 'uninvited';
}

export async function access(user: Identity) {
  const [member] = await db
    .select()
    .from(schema.workspaceMember)
    .where(eq(schema.workspaceMember.email, user.email?.toLowerCase() ?? ''));

  return standing(user, member);
}

export async function allowed(user: Identity) {
  return (await access(user)) === 'active';
}

const refusals = {
  removed: {
    error: 'removed',
    errorDescription:
      'You’re no longer part of Lab. Ask the admin if you want to come back.',
  },
  suspended: {
    error: 'suspended',
    errorDescription:
      'Your access to Lab is suspended. Ask the admin to restore it.',
  },
  uninvited: {
    error: 'not_allowed',
    errorDescription:
      'This account isn’t invited to Lab. Ask the admin for an invite.',
  },
};

const origin = new URL(env.LAB_ORIGIN).origin;

export const clearSiteData = ['clear-site-data', '"cache"'] as const;

const safeMethods = new Set(['GET', 'HEAD', 'OPTIONS']);

const openedDirectly = new Set([null, 'none']);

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

export const auth = betterAuth({
  account: { encryptOAuthTokens: true },
  advanced: { ipAddress: { ipAddressHeaders: ['x-real-ip'] } },
  baseURL: env.LAB_ORIGIN,
  basePath: '/api/auth',
  database: drizzleAdapter(db, { provider: 'pg', schema }),
  disabledPaths: [
    '/get-access-token',
    '/link-social',
    '/refresh-token',
    '/revoke-other-sessions',
    '/revoke-sessions',
    '/unlink-account',
    '/update-user',
  ],
  hooks: {
    after: createAuthMiddleware(async (ctx) => {
      if (ctx.path === '/sign-out') {
        ctx.setHeader(...clearSiteData);
      }
    }),
    before: createAuthMiddleware(async (ctx) => {
      if (
        ctx.path === '/expo-authorization-proxy' &&
        !openedDirectly.has(ctx.headers?.get('sec-fetch-site') ?? null)
      ) {
        throw new APIError('FORBIDDEN', {
          message: 'Open sign-in from the Lab app.',
        });
      }
    }),
  },
  plugins: [agentSignIn(), expo(), handoff()],
  secret: env.BETTER_AUTH_SECRET,
  socialProviders: {
    google: {
      clientId: env.GOOGLE_CLIENT_ID,
      clientSecret: env.GOOGLE_CLIENT_SECRET,
    },
  },
  trustedOrigins: ['com.scalzulli.lab://'],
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

export const requireAdmin = createMiddleware<{ Variables: { user: User } }>(
  async (c, next) => {
    if (!isAdmin(c.get('user'))) {
      throw new HTTPException(403, { message: 'Only the admin can do this' });
    }

    await next();
  }
);

export async function requireAccess(user: Identity) {
  const current = await access(user);

  if (current !== 'active') {
    throw new HTTPException(403, {
      message: refusals[current].errorDescription,
    });
  }
}

export const requireUser = createMiddleware<{
  Variables: { sessionId: string; user: User };
}>(async (c, next) => {
  if (fromElsewhere(c.req.raw)) {
    throw new HTTPException(403, {
      message: 'This request came from another site',
    });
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
