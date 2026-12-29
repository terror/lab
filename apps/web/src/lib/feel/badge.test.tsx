import { unreadChatsQueryOptions } from '@/lib/data/conversations';
import { keepStored } from '@/lib/storage';
import { renderWithQuery, stubFetch } from '@/test/helpers';
import { expect, test, vi } from 'vitest';

import { Badge } from './badge';

test('the app icon counts chats to look at and drops old notifications', async () => {
  keepStored('alerts', true);

  const setAppBadge = vi.spyOn(navigator, 'setAppBadge').mockResolvedValue();

  const notifications = ['lab-1', 'lab-2', 'foo'].map((tag) => ({
    close: vi.fn(),
    tag,
  }));

  vi.spyOn(navigator.serviceWorker, 'ready', 'get').mockResolvedValue({
    getNotifications: async () => notifications,
  } as unknown as ServiceWorkerRegistration);

  const waiting = { ask: null, id: 1, title: 'foo' };

  const finished = {
    finishedAt: '2026-01-01T00:00:00.000Z',
    id: 1,
    preview: 'bar',
    scheduled: false,
    title: 'foo',
  };

  let unread: object = {
    chats: [finished, { ...finished, id: 2 }],
    messages: [],
    runs: [],
    waiting: [waiting],
  };

  stubFetch(() => Response.json(unread));

  const { client, screen } = await renderWithQuery(<Badge />);

  const closed = () =>
    notifications.map(({ close }) => close.mock.calls.length);

  await expect.poll(() => setAppBadge.mock.calls).toEqual([[2]]);

  unread = { chats: [], messages: [], runs: [], waiting: [waiting] };

  await client.invalidateQueries(unreadChatsQueryOptions);

  await expect.poll(closed).toEqual([0, 1, 0]);

  await screen.unmount();

  await expect.poll(closed).toEqual([1, 2, 0]);

  expect(setAppBadge.mock.calls).toEqual([[2], [1], [0]]);
});
