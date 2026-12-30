import { defineMiddleware } from 'hono/handler';
import { HTTPException } from 'hono/http-exception';

import type { User } from '../account/auth';
import { type Bucket, take, tooOften } from '../core/rate';
import { isAdmin } from '../core/standing';

function refusal(seconds: number) {
  return new HTTPException(429, { message: tooOften(seconds) });
}

export function checkRate(bucket: Bucket, userId: string) {
  const seconds = take(bucket, userId);

  if (seconds !== undefined) {
    throw refusal(seconds);
  }
}

export function rateLimit(bucket: Bucket) {
  return defineMiddleware<{ Variables: { user: User } }>(async (c, next) => {
    const user = c.get('user');

    if (isAdmin(user)) {
      return next();
    }

    const seconds = take(bucket, user.id);

    if (seconds !== undefined) {
      c.header('Retry-After', String(seconds));

      throw refusal(seconds);
    }

    return next();
  });
}
