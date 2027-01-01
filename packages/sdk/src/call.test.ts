import { expect, test } from 'bun:test';
import { hc } from 'hono/client';

import { call, hasStatus, retryCall } from './call';

async function failure(answer: () => Promise<Response>) {
  const { index } = hc('http://foo', { fetch: answer }) as unknown as {
    index: { $get: () => Parameters<typeof call>[0] };
  };

  try {
    await call(index.$get());
  } catch (error) {
    if (error instanceof Error) {
      return error;
    }
  }

  throw new Error('It didn’t fail');
}

const refuse = (status: number, body: object) => () =>
  failure(async () => Response.json(body, { status }));

test('a failed request says why, and is tried again only when that can help', async () => {
  const lost = await failure(() => Promise.reject(new Error('foo')));
  const gone = await refuse(404, { error: 'bar' })();
  const busy = await refuse(429, { error: 'baz' })();
  const broken = await refuse(500, {})();

  const stopped = new DOMException('qux', 'AbortError');

  expect(
    [lost, gone, busy, broken].map((error) => [
      error.message,
      retryCall(2, error),
      retryCall(3, error),
    ])
  ).toEqual([
    ['Couldn’t reach Lab. Check your connection and try again.', true, false],
    ['bar', false, false],
    ['baz', true, false],
    ['Couldn’t finish that. Try again.', true, false],
  ]);

  expect([hasStatus(gone, 404), hasStatus(busy, 404)]).toEqual([true, false]);
  expect(await failure(() => Promise.reject(stopped))).toBe(stopped);
});
