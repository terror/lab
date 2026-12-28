import { unreadChatsQueryOptions } from '@/lib/data/conversations';
import { renderWithQuery, stubFetch } from '@/test/helpers';
import { expect, test, vi } from 'vitest';

import { MenuBar } from './menu-bar';

test('the menu bar flask follows what Lab is doing', async () => {
  const invoke = vi.fn(
    async (_command: string, _args?: Record<string, unknown>) => {}
  );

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

  const told = (command: string) =>
    invoke.mock.calls.filter(([name]) => name === command).at(-1)?.[1];

  const shown = (activity: string, isFinished = false, moving = true) =>
    expect
      .poll(() => told('show_activity'))
      .toEqual({ activity, finished: isFinished, moving });

  const next = (chats: object) => {
    unread = chats;

    return client.invalidateQueries(unreadChatsQueryOptions);
  };

  await shown('running');

  expect(told('show_chats')).toEqual({
    running: [{ tag: 'lab-1', title: 'Untitled chat' }],
    waiting: [],
  });

  await next({ chats: [older, finished], runs: [], waiting: [] });
  await shown('idle', true);

  await next({ chats: [older, finished], runs: [], waiting: [waiting] });
  await shown('waiting');

  expect(told('show_chats')).toEqual({
    running: [],
    waiting: [{ tag: 'lab-2', title: 'baz' }],
  });

  await screen.unmount();
  await shown('idle', false, false);

  expect(told('show_chats')).toEqual({ running: [], waiting: [] });

  delete window.labDesktop;
});
