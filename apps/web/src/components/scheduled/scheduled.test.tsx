import { renderWithRouter, sentPaths, stubFetch } from '@/test/helpers';
import { expect, test, vi } from 'vitest';

import { Scheduled } from './scheduled';

test('deleting a scheduled task asks first', async () => {
  const fetch = stubFetch(({ pathname }) =>
    pathname === '/api/schedules'
      ? Response.json({
          tasks: [
            {
              conversationId: null,
              cron: '0 9 * * 1',
              description: 'bar',
              enabled: true,
              id: 7,
              lastRunAt: null,
              nextRunAt: null,
              prompt: 'baz',
              timezone: 'UTC',
              title: 'foo',
            },
          ],
        })
      : Response.json({ default: null, models: [] })
  );

  const { screen } = await renderWithRouter(Scheduled);

  await screen.getByRole('button', { name: 'Options for foo' }).click();
  await screen.getByRole('menuitem', { name: 'Delete' }).click();
  await screen
    .getByRole('alertdialog')
    .getByRole('button', { name: 'Delete' })
    .click();

  await expect
    .poll(() => sentPaths(fetch, 'DELETE'))
    .toEqual(['/api/schedules/7']);
});

test('a task links to its chat and an empty filter says so', async () => {
  stubFetch(({ pathname }) =>
    pathname === '/api/schedules'
      ? Response.json({
          tasks: [
            {
              conversationId: 7,
              description: 'bar',
              enabled: true,
              id: 1,
              nextRunAt: null,
              title: 'foo',
            },
          ],
        })
      : Response.json({ default: null, models: [] })
  );

  const { screen } = await renderWithRouter(Scheduled);

  await expect
    .element(screen.getByRole('link', { name: /^foo/ }))
    .toHaveAttribute('href', '/c/7');

  await screen.getByRole('button', { name: 'Paused' }).click();

  await expect.element(screen.getByText('No paused tasks')).toBeVisible();
});

test('a running task shows the working mark and an unread one its dot', async () => {
  const task = {
    description: 'bar',
    enabled: true,
    lastRunAt: null,
    nextRunAt: null,
  };

  const responses: Record<string, unknown> = {
    '/api/conversations/unread': {
      chats: [
        { finishedAt: '', id: 8, preview: '', scheduled: true, title: '' },
      ],
      runs: [{ id: 9, startedAt: null, step: null, title: null, tool: null }],
      waiting: [],
    },
    '/api/schedules': {
      tasks: [
        { ...task, conversationId: 7, id: 1, running: true, title: 'foo' },
        { ...task, conversationId: 8, id: 2, running: false, title: 'baz' },
      ],
    },
  };

  stubFetch(({ pathname }) =>
    Response.json(responses[pathname] ?? { default: null, models: [] })
  );

  const { screen } = await renderWithRouter(Scheduled);

  await expect
    .element(screen.getByRole('link', { name: /Running$/ }))
    .toHaveAttribute('href', '/c/7');

  await expect
    .element(screen.getByRole('link', { name: /Unread$/ }))
    .toHaveAttribute('href', '/c/8');
});

test('a task that missed or failed a run says why', async () => {
  const task = {
    description: 'bar',
    enabled: true,
    lastRunAt: new Date(Date.now() - 7_200_000).toISOString(),
    nextRunAt: null,
    title: 'foo',
  };

  stubFetch(({ pathname }) =>
    pathname === '/api/schedules'
      ? Response.json({
          tasks: [
            { ...task, conversationId: 7, id: 1, lastError: 'baz' },
            { ...task, conversationId: 8, failure: 'model_error', id: 2 },
          ],
        })
      : Response.json({ default: null, models: [] })
  );

  const { screen } = await renderWithRouter(Scheduled);

  await expect
    .poll(() =>
      screen
        .getByRole('link')
        .elements()
        .map(({ textContent }) => textContent)
    )
    .toEqual([
      'foobarMissed a run 2 hours ago · baz',
      'foobarLast run failed 2 hours ago · Couldn’t get an answer from the model',
    ]);
});

test('next runs stay current while the page is open', async () => {
  vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
  vi.setSystemTime(new Date('2026-01-01T00:00:00Z'));

  stubFetch(({ pathname }) =>
    pathname === '/api/schedules'
      ? Response.json({
          tasks: [
            {
              conversationId: null,
              description: 'bar',
              enabled: true,
              id: 1,
              nextRunAt: '2026-01-01T00:03:00.000Z',
              title: 'foo',
            },
          ],
        })
      : Response.json({ default: null, models: [] })
  );

  try {
    const { screen } = await renderWithRouter(Scheduled);

    await expect
      .element(screen.getByText('bar · Next run in 3 minutes'))
      .toBeVisible();

    vi.advanceTimersByTime(120_000);

    await expect
      .element(screen.getByText('bar · Next run in 1 minute'))
      .toBeVisible();
  } finally {
    vi.useRealTimers();
  }
});

async function runTask(leave: boolean) {
  const started = Promise.withResolvers<Response>();

  stubFetch(({ pathname }, init) => {
    if (init?.method === 'POST') {
      return started.promise;
    }

    return pathname === '/api/schedules'
      ? Response.json({
          tasks: [
            {
              conversationId: 7,
              description: 'bar',
              enabled: true,
              id: 1,
              nextRunAt: null,
              title: 'foo',
            },
          ],
        })
      : Response.json({ default: null, models: [] });
  });

  const { client, router, screen } = await renderWithRouter(Scheduled, {
    path: '/scheduled',
  });

  await screen.getByRole('button', { name: 'Options for foo' }).click();
  await screen.getByRole('menuitem', { name: 'Run now' }).click();
  await expect.poll(() => client.isMutating()).toBe(1);

  if (leave) {
    await router.navigate({ to: '/library' });
  }

  started.resolve(Response.json({ task: { conversationId: 7 } }));

  await expect.poll(() => client.isMutating()).toBe(0);
  await screen.unmount();

  return router.state.location.pathname;
}

test('a task you ran opens its chat only if you stay on the page', async () => {
  expect([await runTask(false), await runTask(true)]).toEqual([
    '/c/7',
    '/library',
  ]);
});
