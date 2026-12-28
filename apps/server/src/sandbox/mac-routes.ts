import { getBunServer } from '@hono/bun';
import type { MacEvent } from '@lab/protocol/schemas';
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { HTTPException } from 'hono/http-exception';
import { streamSSE } from 'hono/streaming';
import { z } from 'zod';

import { requireUser } from '../account/auth';
import { type BunServer, streamUser } from '../chats/event-streams';
import { uuidParam, validator } from '../http/validator';
import { MAX_SAVE_BYTES } from './files';
import {
  type MacRequest,
  answerMac,
  answerMacFile,
  macOf,
  macReply,
  openMacLink,
} from './mac';

const HEARTBEAT_MS = 25_000;

const REPLY_BYTES = 2_000_000;

const device = validator('query', z.object({ device: z.string().min(1) }));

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

    getBunServer<BunServer>(c)?.timeout(c.req.raw, 0);

    return streamSSE(c, async (stream) => {
      const closed = Promise.withResolvers<void>();

      stream.onAbort(() => closed.resolve());

      const release = openMacLink(ownerId, {
        close: closed.resolve,
        device: id,
        send: (request: MacRequest) => {
          void stream.writeSSE({
            data: JSON.stringify(request),
            event: 'request' satisfies MacEvent,
          });
        },
      });

      await stream.writeSSE({ data: '', event: 'ready' satisfies MacEvent });

      const beat = async () => {
        if (await streamUser(c.req.raw.headers).catch(() => undefined)) {
          await stream.write(': ping\n\n');
        } else {
          closed.resolve();
        }
      };

      const heartbeat = setInterval(() => {
        void beat();
      }, HEARTBEAT_MS);

      await closed.promise;

      clearInterval(heartbeat);
      release();
    });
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
