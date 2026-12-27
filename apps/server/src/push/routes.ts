import { schema } from '@lab/db';
import { Hono } from 'hono';
import { z } from 'zod';

import { requireUser } from '../account/auth';
import { db } from '../core/db';
import { validator } from '../http/validator';
import { publicKey } from './send';

const table = schema.pushSubscription;

const services =
  /^(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|(.+\.)?push\.apple\.com|.+\.notify\.windows\.com)$/;

const subscription = validator(
  'json',
  z.object({
    endpoint: z.url({ hostname: services, protocol: /^https$/ }).max(2_000),
    keys: z.object({
      auth: z.base64url().length(22),
      p256dh: z.base64url().length(87),
    }),
  })
);

const push = new Hono()
  .use(requireUser)
  .get('/', (c) => c.json({ key: publicKey }))
  .put('/', subscription, async (c) => {
    const { endpoint, keys } = c.req.valid('json');

    const values = { ...keys, sessionId: c.get('sessionId') };

    await db
      .insert(table)
      .values({ ...values, endpoint })
      .onConflictDoUpdate({ set: values, target: table.endpoint });

    return c.body(null, 204);
  });

export default push;
