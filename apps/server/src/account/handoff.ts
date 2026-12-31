import { schema } from '@lab/db';
import type { BetterAuthPlugin } from 'better-auth';
import {
  APIError,
  createAuthEndpoint,
  formCsrfMiddleware,
  sessionMiddleware,
} from 'better-auth/api';
import { setSessionCookie } from 'better-auth/cookies';
import { generateRandomString } from 'better-auth/crypto';
import { and, eq, gt } from 'drizzle-orm';
import { createHash } from 'node:crypto';
import { z } from 'zod';

import { db } from '../core/db';
import { accessTurn } from './access';

const LIFETIME_MS = 2 * 60_000;

const digestSchema = z.string().regex(/^[\w-]{43}$/);

const handoffSchema = z.object({
  challenge: digestSchema,
  sessionId: z.string(),
  userId: z.string(),
});

function digest(value: string) {
  return createHash('sha256').update(value).digest('base64url');
}

function identifier(token: string) {
  return `handoff:${digest(token)}`;
}

function expired() {
  return new APIError('BAD_REQUEST', {
    message: 'This sign-in expired. Try again.',
  });
}

async function lasts(sessionId: string) {
  const rows = await db
    .select({ id: schema.session.id })
    .from(schema.session)
    .where(
      and(
        eq(schema.session.id, sessionId),
        gt(schema.session.expiresAt, new Date())
      )
    );

  return rows.length > 0;
}

export function handoff() {
  return {
    endpoints: {
      acceptHandoff: createAuthEndpoint(
        '/handoff/accept',
        {
          body: z.object({ token: z.string(), verifier: digestSchema }),
          method: 'POST',
          use: [formCsrfMiddleware],
        },
        async (ctx) => {
          const { internalAdapter } = ctx.context;

          const { token, verifier } = ctx.body;

          const stored = await internalAdapter.consumeVerificationValue(
            identifier(token)
          );

          const offer =
            stored && stored.expiresAt > new Date()
              ? handoffSchema.safeParse(JSON.parse(stored.value)).data
              : undefined;

          if (offer?.challenge !== digest(verifier)) {
            throw expired();
          }

          const user = await internalAdapter.findUserById(offer.userId);

          if (!user) {
            throw expired();
          }

          const session = await accessTurn(user.email, async () => {
            if (!(await lasts(offer.sessionId))) {
              throw expired();
            }

            return internalAdapter.createSession(user.id);
          });

          await setSessionCookie(ctx, { session, user });

          return ctx.json({ success: true });
        }
      ),
      offerHandoff: createAuthEndpoint(
        '/handoff/offer',
        {
          body: z.object({ challenge: digestSchema }),
          method: 'POST',
          use: [sessionMiddleware],
        },
        async (ctx) => {
          const token = generateRandomString(32, 'a-z', 'A-Z', '0-9');

          const { session, user } = ctx.context.session;

          await ctx.context.internalAdapter.createVerificationValue({
            expiresAt: new Date(Date.now() + LIFETIME_MS),
            identifier: identifier(token),
            value: JSON.stringify({
              challenge: ctx.body.challenge,
              sessionId: session.id,
              userId: user.id,
            }),
          });

          return ctx.json({ token });
        }
      ),
    },
    id: 'handoff',
  } satisfies BetterAuthPlugin;
}
