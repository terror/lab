import { Notifications } from '@/components/settings/notifications';
import { preferencesQueryOptions } from '@/lib/data/preferences';
import { createQueryClient } from '@/lib/data/query-client';
import { hide, renderWithRouter, stubFetch } from '@/test/helpers';
import { defaultPreferences } from '@lab/protocol/preferences';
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

test('turning notifications on tells you about chats while Lab is in the background', async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });

  vi.stubGlobal('Notification', FakeNotification);

  const quiet = {
    chats: [],
    messages: [],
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

  const client = createQueryClient();

  client.setQueryData(preferencesQueryOptions.queryKey, defaultPreferences);

  const { router, screen } = await renderWithRouter(
    () => (
      <>
        <Notifications />
        <Alerts />
      </>
    ),
    { client }
  );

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
        preview: 'bar\n\nqux',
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
    messages: [
      {
        from: 'corge',
        id: 5,
        preview: 'bar',
        sentAt: '2026-01-01T00:00:00.000Z',
        title: 'baz',
      },
      {
        from: 'corge',
        id: 6,
        mentioned: true,
        preview: 'bar',
        sentAt: '2026-01-01T00:00:00.000Z',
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

  await expect
    .poll(() => {
      vi.advanceTimersByTime(2_000);

      return fetch.mock.calls.length;
    })
    .toBeGreaterThan(2);

  FakeNotification.shown[4]?.dispatchEvent(new Event('click'));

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
    { body: 'bar', tag: 'lab-5', title: 'corge · baz' },
    { body: 'bar', tag: 'lab-6', title: 'corge mentioned you · baz' },
    { body: 'bar qux', tag: 'lab-2', title: 'baz' },
    {
      body: 'Couldn’t finish this answer',
      tag: 'lab-4',
      title: 'baz',
    },
  ]);
});
