import { Hono } from 'hono';
import { z } from 'zod';

import { requireUser } from '../account/auth';
import { validator } from '../http/validator';

const FRESH_MS = 90_000;

const signs = new Map<string, { seen: number; used: number }>();

function around() {
  const oldest = Date.now() - FRESH_MS;

  for (const [id, { seen }] of signs) {
    if (seen < oldest) {
      signs.delete(id);
    }
  }

  return Object.fromEntries(
    [...signs].map(([id, { used }]) => [
      id,
      used < oldest ? ('away' as const) : ('online' as const),
    ])
  );
}

const sign = validator('json', z.object({ active: z.boolean() }));

const presence = new Hono().use(requireUser).post('/', sign, (c) => {
  const { id } = c.get('user');

  const now = Date.now();

  signs.set(id, {
    seen: now,
    used: c.req.valid('json').active ? now : (signs.get(id)?.used ?? 0),
  });

  return c.json({ people: around() });
});

export default presence;
