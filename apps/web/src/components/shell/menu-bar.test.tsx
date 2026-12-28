import { unreadChatsQueryOptions } from '@/lib/data/conversations';
import { renderWithQuery, stubFetch } from '@/test/helpers';
import { expect, test, vi } from 'vitest';

import { MenuBar } from './menu-bar';

test('the menu bar flask follows what Lab is doing', async () => {
  const invoke = vi.fn(async () => {});

  window.labDesktop = { invoke };

  const run = { id: 1, startedAt: null, step: null, title: null, tool: null };

  const finished = {
    finishedAt: '2026-01-01T00:00:00.000Z',
    id: 1,
    preview: 'foo',
    scheduled: false,
    title: 'bar',
  };

  const older = { ...finished, finishedAt: '2025-01-01T00:00:00.000Z', id: 3 };

  const waiting = { ask: null, id: 2, title: 'baz' };

  let unread: object = { chats: [older], runs: [run], waiting: [] };

  stubFetch(() => Response.json(unread));

  const { client, screen } = await renderWithQuery(<MenuBar />);

  const shown = (activity: string, isFinished = false, moving = true) =>
    expect
      .poll(() => invoke.mock.lastCall)
      .toEqual(['show_activity', { activity, finished: isFinished, moving }]);

  const next = (chats: object) => {
    unread = chats;

    return client.invalidateQueries(unreadChatsQueryOptions);
  };

  await shown('running');

  await next({ chats: [older, finished], runs: [], waiting: [] });
  await shown('idle', true);

  await next({ chats: [older, finished], runs: [], waiting: [waiting] });
  await shown('waiting');

  await screen.unmount();
  await shown('idle', false, false);

  delete window.labDesktop;
});
