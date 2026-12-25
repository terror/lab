import { Notifications } from '@/components/settings/notifications';
import { setStorageUser } from '@/lib/storage';
import { renderWithQuery, stubFetch } from '@/test/helpers';
import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRouter,
} from '@tanstack/react-router';
import { expect, test, vi } from 'vitest';

import { Alerts } from './alerts';

class FakeNotification extends EventTarget {
  static permission = 'default';
  static shown: FakeNotification[] = [];

  static requestPermission() {
    FakeNotification.permission = 'granted';

    return Promise.resolve('granted');
  }

  close = vi.fn();
  options: NotificationOptions;
  title: string;

  constructor(title: string, options: NotificationOptions) {
    super();

    this.options = options;
    this.title = title;

    FakeNotification.shown.push(this);
  }
}

function hide(hidden: boolean) {
  Object.defineProperty(document, 'hidden', {
    configurable: true,
    get: () => hidden,
  });

  document.dispatchEvent(new Event('visibilitychange'));
}

test('turning notifications on tells you about chats while Lab is in the background', async () => {
  vi.stubGlobal('Notification', FakeNotification);

  const restore = setStorageUser('foo');

  const quiet = {
    chats: [],
    runs: [{ id: 1, startedAt: null, step: null, title: null, tool: null }],
    waiting: [
      {
        ask: { action: 'quux', callId: 'b', kind: 'approval', summary: [] },
        id: 3,
        title: null,
      },
    ],
  };

  let unread: object = quiet;

  const fetch = stubFetch(() => Response.json(unread));

  const router = createRouter({
    history: createMemoryHistory(),
    routeTree: createRootRoute({
      component: () => (
        <>
          <Notifications />
          <Alerts />
        </>
      ),
    }),
  });

  const { screen } = await renderWithQuery(<RouterProvider router={router} />);

  await screen.getByRole('switch').click();

  await expect.element(screen.getByRole('switch')).toBeChecked();

  hide(true);

  await expect.poll(() => fetch.mock.calls.length).toBe(1);

  unread = {
    ...quiet,
    chats: [
      {
        finishedAt: '2026-01-01T00:00:00.000Z',
        id: 2,
        preview: 'bar',
        scheduled: false,
        title: 'baz',
      },
      {
        failure: 'faulted',
        finishedAt: '2026-01-01T00:00:00.000Z',
        id: 4,
        preview: 'bar',
        scheduled: true,
        title: 'baz',
      },
    ],
    waiting: [
      {
        ask: { action: 'qux', callId: 'a', kind: 'approval', summary: [] },
        id: 3,
        title: null,
      },
    ],
  };

  await expect.poll(() => fetch.mock.calls.length, { timeout: 6_000 }).toBe(3);

  FakeNotification.shown[2]?.dispatchEvent(new Event('click'));

  await expect.poll(() => router.state.location.pathname).toBe('/c/2');

  expect(
    FakeNotification.shown.map(({ options, title }) => ({ ...options, title }))
  ).toEqual([
    {
      body: 'Lab will tell you when a chat needs you or finishes.',
      tag: 'lab-alerts',
      title: 'Notifications are on',
    },
    { body: 'qux', tag: 'lab-3', title: 'Needs you · Untitled chat' },
    { body: 'bar', tag: 'lab-2', title: 'Done · baz' },
    {
      body: 'Couldn’t finish this answer',
      tag: 'lab-4',
      title: 'Didn’t finish · baz',
    },
  ]);

  Reflect.deleteProperty(document, 'hidden');
  restore();
  vi.unstubAllGlobals();
});
