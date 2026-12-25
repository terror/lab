import { expect, mock, test } from 'bun:test';

await mock.module('./auth', () => ({
  authClient: { getCookie: async () => '' },
  origin: 'http://foo.test',
}));

const { call, client } = await import('./client');

async function message(respond: () => Promise<Response>) {
  globalThis.fetch = Object.assign(respond, { preconnect: () => {} });

  return call(client.projects.$get()).then(
    () => undefined,
    (error: Error) => error.message
  );
}

test('a failed request explains itself in words', async () => {
  expect([
    await message(() => Promise.reject(new Error('fetch failed: foo'))),
    await message(async () => new Response('foo', { status: 502 })),
    await message(async () => Response.json({ error: 'bar' }, { status: 400 })),
  ]).toEqual([
    'Couldn’t reach Lab. Check your connection and try again.',
    'Couldn’t finish that. Try again.',
    'bar',
  ]);
});
