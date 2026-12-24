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

const { signOut } = await import('./auth');

test('signing out clears the query cache', async () => {
  const queryClient = new QueryClient();

  queryClient.setQueryData(['conversations'], 'baz');

  await signOut(queryClient);

  expect(queryClient.getQueryCache().getAll()).toEqual([]);
});

test('a failed sign-out stays signed in', async () => {
  respond.mockImplementation(() => {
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
