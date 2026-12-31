import type { ScheduledTask } from '@/lib/data/schedules';
import '@/index.css';
import { emulateTouch, renderWithQuery, sent, stubFetch } from '@/test/helpers';
import { expect, onTestFinished, test, vi } from 'vitest';

import { TaskDialog } from './task-dialog';

const task: ScheduledTask = {
  conversationId: null,
  cron: '0 9 * * *',
  description: 'bar',
  enabled: true,
  failure: null,
  id: 1,
  lastRunAt: null,
  latestEntryId: null,
  nextRunAt: null,
  prompt: 'baz',
  running: false,
  timezone: 'Asia/Tokyo',
  title: 'foo',
  trashedChatId: null,
  unread: false,
};

async function open(shown: Partial<ScheduledTask> = {}) {
  const options = Intl.DateTimeFormat().resolvedOptions();

  vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockReturnValue({
    ...options,
    timeZone: 'Europe/Paris',
  });

  const fetch = stubFetch(({ pathname }) =>
    Response.json(
      pathname === '/api/computer/places'
        ? { cloud: true, mac: { connected: true, folder: '/foo', name: 'bar' } }
        : {}
    )
  );

  const { screen } = await renderWithQuery(
    <TaskDialog
      onOpenChange={() => undefined}
      open
      task={{ ...task, ...shown }}
    />
  );

  const save = async () => {
    await screen.getByRole('button', { name: 'Save' }).click();

    await expect.poll(() => sent(fetch, 'PATCH').length).toBe(1);

    return sent(fetch, 'PATCH')[0]?.[2];
  };

  return { save, screen };
}

test('everything about a task can be edited', async () => {
  const { save, screen } = await open();

  await screen.getByLabelText('Name').fill('qux');
  await screen.getByLabelText('Prompt').fill('quux');
  await screen.getByRole('button', { name: 'Weekly' }).click();
  await screen.getByRole('button', { name: 'Friday' }).click();
  await screen.getByLabelText('Time', { exact: true }).fill('07:30');
  await screen.getByRole('button', { name: 'Use Paris time' }).click();

  await expect
    .element(screen.getByText('Every Monday and Friday at 7:30 AM, Paris time'))
    .toBeVisible();

  await screen.getByRole('button', { name: 'Your Mac' }).click();
  await screen.getByRole('button', { name: 'Only changes' }).click();

  expect(await save()).toBe(
    JSON.stringify({
      computer: 'mac',
      cron: '30 7 * * 1,5',
      prompt: 'quux',
      quiet: true,
      timezone: 'Europe/Paris',
      title: 'qux',
    })
  );
});

test('on a phone a task opens without the keyboard and can be saved above it', async () => {
  await emulateTouch();

  const { screen } = await open();

  await expect.element(screen.getByRole('dialog')).toHaveFocus();

  const root = document.documentElement;

  root.dataset.keyboard = 'open';
  root.style.setProperty('--visible-height', '300px');

  onTestFinished(() => {
    delete root.dataset.keyboard;
    root.style.removeProperty('--visible-height');
  });

  await expect
    .poll(
      () =>
        screen
          .getByRole('button', { name: 'Save' })
          .element()
          .getBoundingClientRect().bottom
    )
    .toBeLessThan(300);
});

test('saving an edit keeps what changed in the task meanwhile', async () => {
  const { save, screen } = await open();

  await screen.getByLabelText('Name').fill('qux');

  await screen.rerender(
    <TaskDialog
      onOpenChange={() => undefined}
      open
      task={{ ...task, prompt: 'quux' }}
    />
  );

  expect(await save()).toBe('{"title":"qux"}');
});

test('renaming a task leaves its unusual schedule alone', async () => {
  const { save, screen } = await open({ cron: '0 9 * * 1#2' });

  await expect
    .element(screen.getByRole('button', { name: 'Custom' }))
    .toHaveAttribute('aria-pressed', 'true');

  await screen.getByLabelText('Name').fill('qux');

  expect(await save()).toBe('{"title":"qux"}');
});

test('a task can run once, at a time that hasn’t passed', async () => {
  const { save, screen } = await open({ quiet: true });

  await screen.getByRole('button', { name: 'Once' }).click();
  await screen.getByLabelText('Date').fill('2020-01-31');

  await expect
    .element(screen.getByText('Pick a time that hasn’t passed yet'))
    .toBeVisible();

  await expect
    .element(screen.getByRole('button', { name: 'Save' }))
    .toBeDisabled();

  await screen.getByLabelText('Date').fill('2126-01-31');
  await screen.getByLabelText('Time', { exact: true }).fill('15:30');

  await expect
    .element(
      screen.getByText(
        'Once on Thursday, January 31, 2126 at 3:30 PM, Tokyo time'
      )
    )
    .toBeVisible();

  await expect.element(screen.getByText('Tell me')).not.toBeInTheDocument();

  expect(await save()).toBe('{"cron":"2126-01-31T15:30"}');
});

test('a task that ran once can still be renamed', async () => {
  const { save, screen } = await open({ cron: '2020-01-31T09:00' });

  await screen.getByLabelText('Name').fill('qux');

  expect(await save()).toBe('{"title":"qux"}');
});

test('an unfinished schedule can’t be saved', async () => {
  const { screen } = await open();

  await screen.getByRole('button', { name: 'Monthly' }).click();
  await screen.getByLabelText('Day, 1 to 28').fill('31');

  await expect
    .element(screen.getByRole('button', { name: 'Save' }))
    .toBeDisabled();
});
