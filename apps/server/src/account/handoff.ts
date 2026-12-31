import type { BetterAuthPlugin } from 'better-auth';
import {
  APIError,
  createAuthEndpoint,
  formCsrfMiddleware,
  sessionMiddleware,
} from 'better-auth/api';
import { setSessionCookie } from 'better-auth/cookies';
import { generateRandomString } from 'better-auth/crypto';
import { createHash } from 'node:crypto';
import { z } from 'zod';

const LIFETIME_MS = 2 * 60_000;

const digestSchema = z.string().regex(/^[\w-]{43}$/);

const handoffSchema = z.object({
  challenge: digestSchema,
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
              ? handoffSchema.parse(JSON.parse(stored.value))
              : undefined;

          const user =
            offer?.challenge === digest(verifier)
              ? await internalAdapter.findUserById(offer.userId)
              : null;

          if (!user) {
            throw expired();
          }

          const session = await internalAdapter.createSession(user.id);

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

          const { user } = ctx.context.session;

          await ctx.context.internalAdapter.createVerificationValue({
            expiresAt: new Date(Date.now() + LIFETIME_MS),
            identifier: identifier(token),
            value: JSON.stringify({
              challenge: ctx.body.challenge,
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
