import { Hono } from 'hono';
import { z } from 'zod';

import { requireUser } from '../account/auth';
import { validator } from '../http/validator';
import { publicKey } from './send';
import { subscribe } from './service';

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
    await subscribe(c.get('sessionId'), c.req.valid('json'));

    return c.body(null, 204);
  });

export default push;
