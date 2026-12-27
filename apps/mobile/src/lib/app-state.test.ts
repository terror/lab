import { QueryClient, QueryObserver } from '@tanstack/react-query';
import { expect, mock, test } from 'bun:test';

let change: ((status: string) => void) | undefined;

let report: ((state: { isConnected: boolean }) => void) | undefined;

await mock.module('expo-network', () => ({
  addNetworkStateListener: (listener: typeof report) => {
    report = listener;

    return { remove: () => {} };
  },
}));

await mock.module('react-native', () => ({
  AppState: {
    addEventListener: (_: string, listener: (status: string) => void) => {
      change = listener;

      return { remove: () => {} };
    },
  },
  Platform: { OS: 'ios' },
}));

test('coming back to the app refetches what is on screen', async () => {
  const { refetchOnForeground } = await import('./app-state');

  refetchOnForeground();

  const queryClient = new QueryClient();

  queryClient.mount();

  const queryFn = mock(async () => 'foo');

  const observer = new QueryObserver(queryClient, {
    queryFn,
    queryKey: ['foo'],
  });

  const unsubscribe = observer.subscribe(() => {});

  await queryClient.getQueryCache().find({ queryKey: ['foo'] })?.promise;

  change?.('background');
  change?.('active');

  await queryClient.getQueryCache().find({ queryKey: ['foo'] })?.promise;

  unsubscribe();
  queryClient.unmount();

  expect(queryFn).toHaveBeenCalledTimes(2);
});

test('getting the connection back refetches what failed', async () => {
  const { createQueryClient, refetchOnReconnect } = await import('./app-state');

  refetchOnReconnect();

  const queryClient = createQueryClient();

  queryClient.mount();

  report?.({ isConnected: false });

  const queryFn = mock(async () => 'foo').mockRejectedValueOnce(
    new Error('bar')
  );

  const observer = new QueryObserver(queryClient, {
    queryFn,
    queryKey: ['foo'],
    retry: false,
  });

  const unsubscribe = observer.subscribe(() => {});

  await Bun.sleep(0);

  const offline = queryClient.getQueryState(['foo'])?.status;

  report?.({ isConnected: true });

  await Bun.sleep(0);

  unsubscribe();
  queryClient.unmount();

  expect({ data: queryClient.getQueryData(['foo']), offline }).toEqual({
    data: 'foo',
    offline: 'error',
  });
});
