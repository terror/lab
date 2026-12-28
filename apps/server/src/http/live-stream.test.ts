import { expect, spyOn, test } from 'bun:test';
import { Hono } from 'hono';

import { liveStream, onAbort } from './live-stream';

test('a stream that fails to start lets go of everything it opened', async () => {
  const log = spyOn(console, 'error').mockImplementation(() => {});

  const closed = new AbortController();

  const released: string[] = [];

  const app = new Hono().get('/', (c) =>
    liveStream(
      c,
      closed,
      async () => true,
      async (_stream, signal) => {
        onAbort(signal, () => released.push('foo'));

        throw new Error('bar');
      }
    )
  );

  const response = await app.request('/', undefined, { server: undefined });

  await response.text();

  log.mockRestore();

  expect([closed.signal.aborted, released]).toEqual([true, ['foo']]);
});
