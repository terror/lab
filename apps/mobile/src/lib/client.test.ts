import { expect, mock, test } from 'bun:test';

await mock.module('./auth', () => ({
  authClient: { getCookie: async () => '' },
  origin: 'http://foo.test',
}));

const { call, client } = await import('./client');

test('a request that never gets an answer says Lab is out of reach', async () => {
  globalThis.fetch = Object.assign(
    () => Promise.reject(new Error('fetch failed: foo')),
    { preconnect: () => {} }
  );

  expect(
    await call(client.projects.$get()).catch(({ message }: Error) => message)
  ).toBe('Couldn’t reach Lab. Check your connection and try again.');
});
