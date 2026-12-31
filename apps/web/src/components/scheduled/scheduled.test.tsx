import { scheduledSamples } from '@/lib/data/samples';
import '@/index.css';
import { renderWithRouter, sentPaths, stubFetch } from '@/test/helpers';
import { expect, test, vi } from 'vitest';

import { Scheduled } from './scheduled';

function stubNoTasks(capabilities: () => Response) {
  stubFetch(({ pathname }) => {
    if (pathname === '/api/capabilities') {
      return capabilities();
    }

    return Response.json(
      pathname === '/api/schedules'
        ? { tasks: [] }
        : { default: null, models: [] }
    );
  });
}

test('picking a sample writes it in the message box', async () => {
  const ready = { images: true, web: true };

  stubNoTasks(() => Response.json({ fresh: false, ready, tried: {} }));

  const { screen } = await renderWithRouter(Scheduled);

  await screen.getByRole('button', { name: /^Only wake me/ }).click();

  const message = screen.getByLabelText('Message');

  await expect.element(message).toHaveFocus();
  await expect.element(message).toHaveValue(scheduledSamples(ready)[1]?.prompt);
});

test('without samples the empty page says what to do', async () => {
  stubNoTasks(() => new Response(null, { status: 400 }));

  const { screen } = await renderWithRouter(Scheduled);

  await expect
    .element(
      screen.getByText('Describe a task above and Lab will run it on schedule.')
    )
    .toBeVisible();
});

test('a task that ran once is done and can’t be paused', async () => {
  stubFetch(({ pathname }) =>
    pathname === '/api/schedules'
      ? Response.json({
          tasks: [
            {
              conversationId: null,
              cron: '2020-01-31T09:00',
              description: 'bar',
              enabled: true,
              id: 7,
              lastRunAt: '2020-01-31T09:00:00.000Z',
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

  await expect.element(screen.getByText('bar\u00a0· Done')).toBeVisible();

  await screen.getByRole('button', { name: 'Options for foo' }).click();

  await expect
    .element(screen.getByRole('menuitem', { name: 'Run now' }))
    .toBeVisible();

  await expect
    .element(screen.getByRole('menuitem', { name: 'Pause' }))
    .not.toBeInTheDocument();
});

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

test('a task can be edited from its options', async () => {
  stubFetch(({ pathname }) =>
    pathname === '/api/schedules'
      ? Response.json({
          tasks: [
            {
              conversationId: null,
              cron: '0 9 * * *',
              description: 'bar',
              enabled: true,
              id: 7,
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
  await screen.getByRole('menuitem', { name: 'Edit' }).click();

  await expect.element(screen.getByLabelText('Name')).toHaveValue('foo');
});

test('tasks that need a look come first and paused ones last', async () => {
  const task = {
    conversationId: 7,
    description: '',
    enabled: true,
    lastRunAt: '2026-01-01T00:00:00Z',
    nextRunAt: '2100-01-02T00:00:00Z',
  };

  stubFetch(({ pathname }) =>
    pathname === '/api/schedules'
      ? Response.json({
          tasks: [
            { ...task, enabled: false, id: 1, title: 'paused' },
            { ...task, id: 2, title: 'later' },
            {
              ...task,
              id: 3,
              nextRunAt: '2100-01-01T00:00:00Z',
              title: 'sooner',
            },
            { ...task, id: 4, latestEntryId: 9, title: 'unread', unread: true },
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
        .map((link) => [
          link.querySelector('.font-medium')?.textContent,
          link.getAttribute('href'),
        ])
    )
    .toEqual([
      ['unread', '/c/7?at=9'],
      ['sooner', '/c/7'],
      ['later', '/c/7'],
      ['paused', '/c/7'],
    ]);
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
      chats: [],
      runs: [{ id: 9, startedAt: null, step: null, title: null, tool: null }],
      waiting: [],
    },
    '/api/schedules': {
      tasks: [
        { ...task, conversationId: 7, id: 1, running: true, title: 'foo' },
        {
          ...task,
          conversationId: 8,
          id: 2,
          latestEntryId: null,
          title: 'baz',
          unread: true,
        },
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

test('a schedule too long for one line is not cut', async () => {
  stubFetch(({ pathname }) =>
    pathname === '/api/schedules'
      ? Response.json({
          tasks: [
            {
              conversationId: null,
              description: 'foo '.repeat(30).trim(),
              enabled: true,
              id: 1,
              title: 'bar',
            },
          ],
        })
      : Response.json({ default: null, models: [] })
  );

  const { screen } = await renderWithRouter(Scheduled);

  const schedule = screen.getByText(/^foo/);

  await expect.element(schedule).toBeVisible();

  const { clientWidth, scrollWidth } = schedule.element();

  expect(scrollWidth).toBe(clientWidth);
});
