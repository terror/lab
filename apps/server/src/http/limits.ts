import { createMiddleware } from 'hono/factory';
import { HTTPException } from 'hono/http-exception';

import type { User } from '../account/auth';
import { isAdmin } from '../core/standing';

const MINUTE = 60_000;

const buckets = {
  agentMessages: 10,
  agents: 120,
  asks: 10,
  computer: 30,
  connectors: 10,
  dictation: 10,
  messages: 30,
  uploads: 30,
  weather: 60,
};

const hits = new Map<string, number[]>();

type Bucket = keyof typeof buckets;

function take(bucket: Bucket, userId: string) {
  const key = `${bucket}:${userId}`;

  const now = Date.now();

  const recent = (hits.get(key) ?? []).filter((at) => at > now - MINUTE);

  const [oldest] = recent;

  if (oldest !== undefined && recent.length >= buckets[bucket]) {
    return Math.max(1, Math.ceil((oldest + MINUTE - now) / 1000));
  }

  hits.set(key, [...recent, now]);

  return undefined;
}

function tooOften(seconds: number) {
  return new HTTPException(429, {
    message: `You’re doing that too often. Try again in ${seconds} ${seconds === 1 ? 'second' : 'seconds'}.`,
  });
}

export function checkRate(bucket: Bucket, userId: string) {
  const seconds = take(bucket, userId);

  if (seconds !== undefined) {
    throw tooOften(seconds);
  }
}

export function rateLimit(bucket: Bucket) {
  return createMiddleware<{ Variables: { user: User } }>(async (c, next) => {
    const user = c.get('user');

    if (isAdmin(user)) {
      return next();
    }

    const seconds = take(bucket, user.id);

    if (seconds !== undefined) {
      c.header('Retry-After', String(seconds));

      throw tooOften(seconds);
    }

    return next();
  });
}
