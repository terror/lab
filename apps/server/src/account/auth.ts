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

export async function allowed(
  {
    email,
    emailVerified,
  }: {
    email?: string | null;
    emailVerified?: boolean;
  },
  reader: Pick<typeof db, 'select'> = db
) {
  if (emailVerified !== true || typeof email !== 'string') {
    return false;
  }

  if (isAdmin({ email }) || emailAllowed(email, env.LAB_ALLOWED_EMAILS)) {
    return true;
  }

  const [member] = await reader
    .select({ id: schema.workspaceMember.id })
    .from(schema.workspaceMember)
    .where(eq(schema.workspaceMember.email, email.toLowerCase()));

  return member !== undefined;
}

const NOT_ALLOWED =
  'This account isn’t invited to Lab. Ask the admin for an invite.';

const origin = new URL(env.LAB_ORIGIN).origin;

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
  baseURL: env.LAB_ORIGIN,
  basePath: '/api/auth',
  database: drizzleAdapter(db, { provider: 'pg', schema }),
  hooks: {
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
  plugins: [expo()],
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
      if (await allowed(user)) {
        return undefined;
      }

      return {
        error: 'not_allowed',
        errorDescription: NOT_ALLOWED,
      };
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

export const requireUser = createMiddleware<{ Variables: { user: User } }>(
  async (c, next) => {
    if (fromElsewhere(c.req.raw)) {
      throw new HTTPException(403, {
        message: 'This request came from another site',
      });
    }

    const session = await auth.api.getSession({ headers: c.req.raw.headers });

    if (!session) {
      throw new HTTPException(401, { message: 'Sign in to use Lab' });
    }

    if (!(await allowed(session.user))) {
      throw new HTTPException(403, { message: NOT_ALLOWED });
    }

    c.set('user', session.user);

    await next();
  }
);
