import { useDraft } from '@/lib/data/drafts';
import type { ScheduledTask, TaskRun } from '@/lib/data/schedules';
import { dayTime } from '@/lib/time';
import { renderWithRouter, sent, stubFetch } from '@/test/helpers';
import { expect, test } from 'vitest';
import { renderHook } from 'vitest-browser-react';

import { RunsSheet } from './runs-sheet';

const startedAt = new Date().toISOString();

const at = `Today ${dayTime(startedAt).time}`;

const task: ScheduledTask = {
  conversationId: 7,
  cron: '0 * * * *',
  description: 'bar',
  enabled: true,
  failure: null,
  id: 1,
  lastError: null,
  lastRunAt: startedAt,
  latestEntryId: null,
  nextRunAt: null,
  prompt: 'baz',
  quiet: true,
  running: false,
  timezone: 'UTC',
  title: 'foo',
  trashedChatId: null,
  unread: false,
};

function ran(id: number) {
  return {
    entryId: id as TaskRun['entryId'],
    id,
    quiet: true,
    startedAt,
    unread: false,
  };
}

async function open(shown: Partial<ScheduledTask>, runs: TaskRun[] = []) {
  const fetch = stubFetch(({ pathname }) =>
    Response.json(
      pathname === '/api/schedules/1/runs' ? { next: null, runs } : {}
    )
  );

  const rendered = await renderWithRouter(() => (
    <RunsSheet
      now={0}
      onOpenChange={() => undefined}
      open
      task={{ ...task, ...shown }}
    />
  ));

  return { ...rendered, fetch };
}

test('quiet checks and repeated failures fold, and results open the chat', async () => {
  const { screen } = await open({}, [
    { ...ran(6), status: 'failed', text: 'model_error' },
    { ...ran(5), status: 'failed', text: 'model_error' },
    { ...ran(4), status: 'done', text: 'qux' },
    { ...ran(3), status: 'quiet', text: 'quux' },
    { ...ran(2), status: 'quiet', text: 'corge' },
  ]);

  const runs = screen.getByRole('listitem');

  const lines = () => runs.elements().map(({ textContent }) => textContent);

  await expect
    .poll(lines)
    .toEqual([
      `${at} · 2 timesCouldn’t get an answer from the modelRetry`,
      `${at}qux`,
      'Nothing new · 2 checks',
    ]);

  await expect
    .element(screen.getByRole('link', { name: /qux$/ }))
    .toHaveAttribute('href', '/c/7?at=4');

  await screen.getByRole('button', { name: 'Nothing new · 2 checks' }).click();

  await expect
    .poll(() => lines().slice(-2))
    .toEqual([`${at} · quux`, `${at} · corge`]);
});

test('choosing when a task tells you saves at once', async () => {
  const { fetch, screen } = await open({});

  await screen.getByRole('button', { name: 'Every run' }).click();

  await expect
    .poll(() => sent(fetch, 'PATCH'))
    .toEqual([['PATCH', '/api/schedules/1', '{"quiet":false}']]);
});

test('editing a task opens over its runs', async () => {
  const { screen } = await open({});

  await screen.getByRole('button', { name: 'Edit' }).click();

  await expect
    .element(screen.getByRole('dialog', { name: 'Edit foo' }))
    .toBeVisible();
});

test('changing a task starts a message in its chat', async () => {
  const { router, screen } = await open({});

  await screen.getByRole('button', { name: 'Change in chat' }).click();

  await expect.poll(() => router.state.location.pathname).toBe('/c/7');

  const { result } = await renderHook(() => useDraft(7));

  expect(result.current[0]).toBe('Change the “foo” task: ');
});

test('a task whose chat is in the Trash offers to restore it', async () => {
  const { fetch, screen } = await open({
    conversationId: null,
    trashedChatId: 7 as ScheduledTask['trashedChatId'],
  });

  await screen.getByRole('button', { name: 'Restore chat' }).click();

  await expect
    .poll(() => sent(fetch, 'POST').map(([, path]) => path))
    .toEqual(['/api/trash/conversation/7/restore']);
});
