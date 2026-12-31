import { schema } from '@lab/db';
import {
  PASSWORD_LENGTH,
  PASSWORD_MIN_LENGTH,
  PERSON_NAME_LENGTH,
} from '@lab/protocol/lengths';
import type { BetterAuthPlugin } from 'better-auth';
import {
  APIError,
  createAuthEndpoint,
  createAuthMiddleware,
  formCsrfMiddleware,
  getIP,
} from 'better-auth/api';
import { setSessionCookie } from 'better-auth/cookies';
import { generateRandomString } from 'better-auth/crypto';
import { and, eq, like, sql } from 'drizzle-orm';
import { createHash, randomUUID } from 'node:crypto';
import { z } from 'zod';

import { db } from '../core/db';
import { takeAll, tooOften } from '../core/rate';
import { env } from '../env';
import { access, accessTurn, refusals, unfinished } from './access';
import { disconnectAgents } from './agent-sign-in';
import { sameAddress } from './roster';

const LIFETIME_MS = 7 * 24 * 60 * 60_000;

const PREFIX = 'password:';

const SIGN_IN = '/sign-in/email';

const paths = new Set([SIGN_IN, '/password/link', '/password/set']);

const table = schema.verification;

export function passwordsOn() {
  return env.GOOGLE_CLIENT_ID === undefined;
}

function identifier(token: string) {
  return `${PREFIX}${createHash('sha256').update(token).digest('base64url')}`;
}

export async function removeLink(tx: Pick<typeof db, 'delete'>, email: string) {
  await tx
    .delete(table)
    .where(and(like(table.identifier, `${PREFIX}%`), eq(table.value, email)));
}

export async function passwordLink(address: string) {
  const email = address.toLowerCase();

  const token = generateRandomString(32);

  const now = new Date();

  await db.transaction(async (tx) => {
    await removeLink(tx, email);

    await tx.insert(table).values({
      createdAt: now,
      expiresAt: new Date(now.getTime() + LIFETIME_MS),
      id: randomUUID(),
      identifier: identifier(token),
      updatedAt: now,
      value: email,
    });
  });

  return `${new URL(env.LAB_ORIGIN).origin}/set-password#${token}`;
}

export async function setupLink() {
  if (!passwordsOn()) {
    return undefined;
  }

  const email = env.LAB_ADMIN_EMAIL.toLowerCase();

  const [ready] = await db
    .select({ id: schema.account.id })
    .from(schema.account)
    .innerJoin(schema.user, eq(schema.user.id, schema.account.userId))
    .where(
      and(
        eq(schema.account.providerId, 'credential'),
        eq(sql`lower(${schema.user.email})`, email)
      )
    );

  return ready ? undefined : passwordLink(email);
}

function expired() {
  return new APIError('BAD_REQUEST', {
    message:
      'This link expired or was already used. Ask the admin for a new one.',
  });
}

function current(stored: { expiresAt: Date; value: string } | null) {
  if (!stored || stored.expiresAt <= new Date()) {
    throw expired();
  }

  return stored.value;
}

async function checkAccess(email: string) {
  const state = await access({ email, emailVerified: true });

  if (state !== 'active') {
    const { error, errorDescription } = refusals[state];

    throw new APIError('FORBIDDEN', { code: error, message: errorDescription });
  }
}

async function accountFor(email: string) {
  const accounts = await db
    .select()
    .from(schema.user)
    .where(sameAddress(email));

  const exact = accounts.find((account) => account.email === email);

  if (!exact && accounts.length > 1) {
    throw new APIError('CONFLICT', {
      message:
        'More than one account uses this address with different capitals, so Lab can’t tell which is yours. Ask the admin for help.',
    });
  }

  return exact ?? accounts[0];
}

const token = z.string().min(1).max(100);

const attemptSchema = z.object({ email: z.string().toLowerCase() });

function guessed(email: string, address: string | null) {
  return takeAll(['passwords', `${email} ${address}`], ['signIns', email]);
}

export function passwords() {
  return {
    endpoints: {
      readPasswordLink: createAuthEndpoint(
        '/password/link',
        {
          body: z.object({ token }),
          method: 'POST',
          use: [formCsrfMiddleware],
        },
        async (ctx) => {
          const { internalAdapter } = ctx.context;

          const email = current(
            await internalAdapter.findVerificationValue(
              identifier(ctx.body.token)
            )
          );

          await checkAccess(email);

          const known = await accountFor(email);

          return ctx.json({ email, name: known?.name ?? null });
        }
      ),
      setPassword: createAuthEndpoint(
        '/password/set',
        {
          body: z.object({
            name: z.string().trim().min(1).max(PERSON_NAME_LENGTH),
            password: z.string().min(PASSWORD_MIN_LENGTH).max(PASSWORD_LENGTH),
            token,
          }),
          method: 'POST',
          use: [formCsrfMiddleware],
        },
        async (ctx) => {
          const { internalAdapter, password: hasher } = ctx.context;

          const { name } = ctx.body;

          const link = identifier(ctx.body.token);

          const email = current(
            await internalAdapter.findVerificationValue(link)
          );

          await accessTurn(email, async () => {
            await checkAccess(email);

            const known = await accountFor(email);

            current(await internalAdapter.findVerificationValue(link));

            const password = await hasher.hash(ctx.body.password);

            const user = known
              ? await internalAdapter.updateUser(known.id, {
                  email,
                  emailVerified: true,
                })
              : await internalAdapter.createUser(
                  { email, emailVerified: true, name },
                  { method: 'email-password' }
                );

            if (await internalAdapter.findCredentialAccount(user.id)) {
              await internalAdapter.updatePassword(user.id, password);
            } else {
              await internalAdapter.linkAccount({
                accountId: user.id,
                password,
                providerId: 'credential',
                userId: user.id,
              });
            }

            await internalAdapter.deleteUserSessions(user.id);

            await disconnectAgents(user.id).catch(unfinished);

            const session = await internalAdapter.createSession(user.id);

            await internalAdapter.consumeVerificationValue(link);

            await setSessionCookie(ctx, { session, user });
          });

          return ctx.json({ success: true });
        }
      ),
    },
    hooks: {
      before: [
        {
          handler: createAuthMiddleware(async (ctx) => {
            if (!passwordsOn()) {
              throw new APIError('NOT_FOUND');
            }

            const attempt = attemptSchema.safeParse(ctx.body);

            const seconds =
              ctx.path === SIGN_IN && attempt.success
                ? guessed(
                    attempt.data.email,
                    getIP(ctx.headers ?? new Headers(), ctx.context.options)
                  )
                : undefined;

            if (seconds !== undefined) {
              throw new APIError('TOO_MANY_REQUESTS', {
                message: tooOften(seconds),
              });
            }
          }),
          matcher: ({ path }) => path !== undefined && paths.has(path),
        },
      ],
    },
    id: 'passwords',
  } satisfies BetterAuthPlugin;
}
