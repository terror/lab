import type { MacRequest } from '@lab/protocol/mac';
import type { MacEvent } from '@lab/protocol/schemas';
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';

import { requireUser } from '../account/auth';
import { streamUser } from '../chats/event-streams';
import { liveStream, onAbort } from '../http/live-stream';
import { uuidParam, validator } from '../http/validator';
import { MAX_SAVE_BYTES } from './files';
import { answerMac, answerMacFile, macOf, macReply, openMacLink } from './mac';

const REPLY_BYTES = 2_000_000;

const device = validator(
  'query',
  z.object({ device: z.string().min(1), prompts: z.literal('true') })
);

function requirePending(pending: boolean) {
  if (!pending) {
    throw new HTTPException(404, { message: 'Request not found' });
  }
}

const mac = new Hono()
  .use(requireUser)
  .get('/requests', device, async (c) => {
    const { id: ownerId } = c.get('user');

    const { device: id } = c.req.valid('query');

    if ((await macOf(ownerId))?.id !== id) {
      throw new HTTPException(409, { message: 'Lab isn’t using this Mac' });
    }

    const closed = new AbortController();

    return liveStream(
      c,
      closed,
      async (headers) => (await streamUser(headers)) !== undefined,
      async (stream, signal) => {
        const send = (event: MacEvent, data: string) =>
          stream.writeSSE({ data, event });

        const release = openMacLink(ownerId, {
          close: () => closed.abort(),
          device: id,
          send: (request: MacRequest) => {
            void send('request', JSON.stringify(request));
          },
        });

        onAbort(signal, release);

        await send('ready', '');

        await new Promise<void>((resolve) => {
          onAbort(signal, resolve);
        });
      }
    );
  })
  .post(
    '/requests/:id',
    uuidParam,
    validator('json', macReply, REPLY_BYTES),
    (c) => {
      requirePending(
        answerMac(
          c.get('user').id,
          c.req.valid('param').id,
          c.req.valid('json')
        )
      );

      return c.body(null, 204);
    }
  )
  .put(
    '/requests/:id/file',
    uuidParam,
    bodyLimit({ maxSize: MAX_SAVE_BYTES + 1 }),
    async (c) => {
      requirePending(
        answerMacFile(
          c.get('user').id,
          c.req.valid('param').id,
          new Uint8Array(await c.req.arrayBuffer())
        )
      );

      return c.body(null, 204);
    }
  );

export default mac;
