import { QueryClient } from '@tanstack/react-query';
import { expect, mock, test } from 'bun:test';

const stored = new Map<string, string>();

await mock.module('expo-constants', () => ({
  default: { expoConfig: { scheme: 'foo' } },
}));

await mock.module('expo-linking', () => ({ createURL: () => 'foo://' }));

await mock.module('expo-secure-store', () => ({
  getItemAsync: async (key: string) => stored.get(key) ?? null,
  setItemAsync: async (key: string, value: string) => {
    stored.set(key, value);
  },
}));

await mock.module('react-native', () => ({
  AppState: { addEventListener: () => ({ remove: () => {} }) },
  Platform: { OS: 'ios' },
}));

process.env.EXPO_PUBLIC_LAB_ORIGIN = 'http://foo.test';

const respond = mock(() => Response.json({ success: true }));

globalThis.fetch = Object.assign(
  async (input: Request | URL | string) =>
    (input instanceof Request ? input.url : input.toString()).endsWith(
      '/get-session'
    )
      ? Response.json({ session: { token: 'foo' }, user: { id: 'bar' } })
      : respond(),
  { preconnect: () => {} }
);

const { enterAccount, signIn, signOut } = await import('./auth');

test('the next person signed in sees nothing loaded for the last one', () => {
  const queryClient = new QueryClient();

  enterAccount('foo', queryClient);

  queryClient.setQueryData(['conversations'], 'bar');

  enterAccount('foo', queryClient);

  const kept = queryClient.getQueryData(['conversations']);

  enterAccount('baz', queryClient);

  expect({ cached: queryClient.getQueryCache().getAll(), kept }).toEqual({
    cached: [],
    kept: 'bar',
  });
});

test('a failed sign-in says so in plain words', async () => {
  respond.mockImplementationOnce(() => {
    throw new Error('foo');
  });

  expect(await signIn().catch((error: unknown) => error)).toEqual(
    new Error('Couldn’t sign in. Check your connection and try again.')
  );
});

test('signing out clears the query cache', async () => {
  const queryClient = new QueryClient();

  queryClient.setQueryData(['conversations'], 'baz');

  await signOut(queryClient);

  expect(queryClient.getQueryCache().getAll()).toEqual([]);
});

test('a failed sign-out stays signed in', async () => {
  respond.mockImplementationOnce(() => {
    throw new Error('foo');
  });

  const cookie = JSON.stringify({ bar: { expires: null, value: 'baz' } });

  stored.set('lab_cookie', cookie);

  expect(
    await signOut(new QueryClient()).catch((error: unknown) => error)
  ).toEqual(
    new Error('Couldn’t sign out. Check your connection and try again.')
  );

  expect(stored.get('lab_cookie')).toBe(cookie);
});
