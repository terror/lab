import { Notifications } from '@/components/settings/notifications';
import { startPush } from '@/lib/push';
import { stubFetch } from '@/test/helpers';
import { expect, test, vi } from 'vitest';
import { render } from 'vitest-browser-react';

test('a phone is subscribed while notifications are on', async () => {
  const unsubscribe = vi.fn().mockRejectedValueOnce(new Error('foo'));

  const subscription = {
    endpoint: 'foo',
    toJSON: () => ({ keys: { auth: 'bar', p256dh: 'baz' } }),
    unsubscribe,
  };

  const subscribe = vi.fn(async () => subscription);

  vi.spyOn(navigator, 'maxTouchPoints', 'get').mockReturnValue(5);

  vi.spyOn(navigator.serviceWorker, 'ready', 'get').mockResolvedValue({
    pushManager: { getSubscription: async () => subscription, subscribe },
  } as unknown as ServiceWorkerRegistration);

  vi.stubGlobal('Notification', {
    permission: 'default',
    requestPermission: async () => 'granted',
  });

  const fetch = stubFetch((_url, init) =>
    init?.method === 'PUT'
      ? new Response(null, { status: 204 })
      : Response.json({ key: 'qux' })
  );

  const screen = await render(<Notifications />);

  const control = screen.getByRole('switch');

  await control.click();

  await expect.element(control).toBeChecked();

  await control.click();

  await expect.poll(() => unsubscribe.mock.calls.length).toBe(1);
  await expect.element(control).toBeChecked();

  await control.click();

  await expect.element(control).not.toBeChecked();

  expect([subscribe.mock.calls, fetch.mock.calls[1]?.[1]?.body]).toEqual([
    [[{ applicationServerKey: 'qux', userVisibleOnly: true }]],
    JSON.stringify({
      endpoint: 'foo',
      keys: { auth: 'bar', p256dh: 'baz' },
    }),
  ]);
});

test('a phone subscribes again when the server’s key has changed', async () => {
  const unsubscribe = vi.fn(async () => true);

  const subscription = (endpoint: string) => ({
    endpoint,
    toJSON: () => ({ keys: { auth: 'bar', p256dh: 'baz' } }),
    unsubscribe,
  });

  const subscribe = vi.fn(async () =>
    unsubscribe.mock.calls.length > 0
      ? subscription('new')
      : Promise.reject(new DOMException('foo', 'InvalidStateError'))
  );

  vi.spyOn(navigator.serviceWorker, 'ready', 'get').mockResolvedValue({
    pushManager: {
      getSubscription: async () => subscription('old'),
      subscribe,
    },
  } as unknown as ServiceWorkerRegistration);

  const fetch = stubFetch((_url, init) =>
    init?.method === 'PUT'
      ? new Response(null, { status: 204 })
      : Response.json({ key: 'qux' })
  );

  await startPush();

  expect([subscribe.mock.calls.length, fetch.mock.calls[1]?.[1]?.body]).toEqual(
    [
      2,
      JSON.stringify({ endpoint: 'new', keys: { auth: 'bar', p256dh: 'baz' } }),
    ]
  );
});
