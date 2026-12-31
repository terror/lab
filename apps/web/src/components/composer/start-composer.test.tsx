import { useLatestChats } from '@/lib/data/conversations';
import {
  renderWithQuery,
  renderWithRouter,
  sent,
  stubFetch,
} from '@/test/helpers';
import { onlineManager } from '@tanstack/react-query';
import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { expect, test, vi } from 'vitest';
import { userEvent } from 'vitest/browser';

import { StartComposer } from './start-composer';

const matchMedia = window.matchMedia.bind(window);

function stubStart(
  start: () => Response | Promise<Response> = () =>
    Response.json({ id: 1 }, { status: 201 })
) {
  return stubFetch(({ pathname }, init) =>
    pathname === '/api/conversations' && init?.method === 'POST'
      ? start()
      : Response.json({
          default: null,
          items: [],
          models: [],
          next: null,
          ready: { images: false, web: false },
          skills: [{ id: 'baz', name: 'baz' }],
        })
  );
}

async function open(ui: ReactNode) {
  const fetch = stubStart();

  const rootRoute = createRootRoute();

  const router = createRouter({
    history: createMemoryHistory(),
    routeTree: rootRoute.addChildren([
      createRoute({
        component: () => ui,
        getParentRoute: () => rootRoute,
        path: '/',
      }),
      createRoute({
        component: () => null,
        getParentRoute: () => rootRoute,
        path: '/c/$id',
      }),
    ]),
  });

  const { screen } = await renderWithQuery(<RouterProvider router={router} />);

  const prompts = () =>
    sent(fetch, 'POST').flatMap(([, path, body]) =>
      path === '/api/conversations' && typeof body === 'string'
        ? [JSON.parse(body).content]
        : []
    );

  return { prompts, router, screen };
}

test('starting a chat sends the prompt and clears the draft', async () => {
  const { prompts, router, screen } = await open(
    <StartComposer draft='scheduled' prompt={(content) => `bar ${content}`} />
  );

  await screen.getByLabelText('Message').fill('foo');
  await screen.getByLabelText('Message').click();
  await userEvent.keyboard('{Enter}');

  await expect.poll(() => router.state.location.pathname).toBe('/c/1');

  expect(prompts()).toEqual(['bar foo']);

  await expect
    .poll(() => window.localStorage.getItem('lab:foo:draft:scheduled'))
    .toBeNull();
});

test('a chat started offline says so and starts once Lab is back online', async ({
  onTestFinished,
}) => {
  onTestFinished(() => onlineManager.setOnline(true));

  const fetch = stubStart();

  const { screen } = await renderWithRouter(() => (
    <StartComposer draft='new' />
  ));

  await screen.getByLabelText('Message').fill('foo');

  onlineManager.setOnline(false);

  await screen.getByRole('button', { name: 'Send' }).click();

  const status = screen.getByText(
    'You’re offline. Lab will send this when you’re back.'
  );

  await expect.element(status).toBeVisible();

  const started = () => sent(fetch, 'POST').length;

  const before = started();

  onlineManager.setOnline(true);

  await expect.element(status).not.toBeInTheDocument();
  await expect.poll(started).toBe(1);

  expect(before).toBe(0);
});

test('option-enter or the menu starts a chat in the background and stays on the page', async () => {
  const { prompts, router, screen } = await open(
    <StartComposer background draft='scheduled' />
  );

  const message = screen.getByLabelText('Message');

  await message.fill('foo');
  await message.click();
  await userEvent.keyboard('{Alt>}{Enter}{/Alt}');

  await expect.element(message).toHaveValue('');

  await message.fill('bar');
  await screen.getByRole('button', { name: 'Add to your message' }).click();
  await screen.getByRole('menuitem', { name: /^Start in background/ }).click();

  await expect.element(message).toHaveValue('');

  expect([prompts(), router.state.location.pathname]).toEqual([
    ['foo', 'bar'],
    '/',
  ]);
});

test('on a phone the attach sheet starts a chat in the background', async () => {
  vi.spyOn(window, 'matchMedia').mockImplementation((query) =>
    matchMedia(
      query === '(pointer: coarse) and (max-width: 767px)' ? 'all' : query
    )
  );

  const { prompts, router, screen } = await open(
    <StartComposer background draft='scheduled' />
  );

  const message = screen.getByLabelText('Message');

  await message.fill('foo');
  await screen.getByRole('button', { name: 'Add to your message' }).click();
  await screen.getByRole('button', { name: 'Start in background' }).click();

  await expect.element(message).toHaveValue('');
  await expect.element(screen.getByRole('dialog')).not.toBeInTheDocument();

  expect([prompts(), router.state.location.pathname]).toEqual([['foo'], '/']);
});

test('a skill starts a chat on its own and goes once it is sent', async () => {
  const { prompts, screen } = await open(
    <StartComposer background draft='scheduled' />
  );

  await screen.getByRole('button', { name: 'Add to your message' }).click();
  await screen
    .getByRole('menuitem', { name: /^Use a skill or action/ })
    .click();
  await screen.getByRole('option', { name: 'baz' }).click();
  await userEvent.keyboard('{Alt>}{Enter}{/Alt}');

  await expect
    .element(screen.getByRole('button', { name: 'Remove baz' }))
    .not.toBeInTheDocument();

  expect(prompts()).toEqual(['Use the “baz” skill.']);
});

test('what you type while a chat starts in the background stays', async () => {
  const started = Promise.withResolvers<Response>();

  stubStart(() => started.promise);

  const { client, screen } = await renderWithRouter(() => (
    <StartComposer background draft='scheduled' />
  ));

  const message = screen.getByLabelText('Message');

  await message.fill('foo');
  await message.click();
  await userEvent.keyboard('{Alt>}{Enter}{/Alt}');
  await message.fill('bar');

  started.resolve(Response.json({ id: 1 }, { status: 201 }));

  await expect.poll(() => client.isMutating()).toBe(0);
  await expect.element(message).toHaveValue('bar');
});

test('a chat starts on the computer you pick', async () => {
  const fetch = stubFetch(({ pathname }, init) => {
    if (init?.method === 'POST') {
      return Response.json({ id: 1 }, { status: 201 });
    }

    return Response.json(
      pathname === '/api/computer/places'
        ? {
            cloud: true,
            mac: { connected: true, folder: '/Users/foo/bar', name: 'baz' },
          }
        : { default: null, models: [], ready: {}, skills: [] }
    );
  });

  const { screen } = await renderWithRouter(() => (
    <StartComposer draft='new' />
  ));

  await screen
    .getByRole('button', { name: 'Computer: Lab’s computer' })
    .click();
  await screen
    .getByRole('menuitemradio', {
      name: /^Your Mac/,
    })
    .click();

  const message = screen.getByLabelText('Message');

  await message.fill('/cloud');
  await screen
    .getByRole('option', { name: /^Switch to Lab’s computer/ })
    .click();
  await message.fill('/mac');
  await screen.getByRole('option', { name: /^Switch to your Mac/ }).click();
  await message.fill('foo');
  await screen.getByRole('button', { name: 'Send' }).click();

  await expect
    .poll(() =>
      sent(fetch, 'POST').map(([, , body]) =>
        typeof body === 'string' ? JSON.parse(body) : body
      )
    )
    .toEqual([
      {
        attachments: [],
        computer: 'mac',
        content: 'foo',
        requestId: expect.any(String),
      },
    ]);
});

function Listed() {
  useLatestChats();

  return <StartComposer draft='new' />;
}

test('a started chat clears its draft without waiting for the chat list', async () => {
  stubFetch(({ pathname }, init) => {
    if (init?.method === 'POST') {
      return Response.json({ id: 1 }, { status: 201 });
    }

    return pathname === '/api/conversations'
      ? new Promise<Response>(() => {})
      : Response.json({ default: null, models: [] });
  });

  const { screen } = await renderWithRouter(Listed);

  const message = screen.getByLabelText('Message');

  await message.fill('foo');
  await screen.getByRole('button', { name: 'Send' }).click();

  await expect.element(message).toHaveValue('');
});

test('an attached file waits for you to come back and goes once it is sent', async () => {
  const { router, screen } = await open(<StartComposer draft='new' />);

  const attached = screen.getByRole('button', { name: 'Remove foo.txt' });

  await userEvent.upload(
    document.querySelector('input[type=file]') ?? document.body,
    new File(['bar'], 'foo.txt', { type: 'text/plain' })
  );

  await expect.element(attached).toBeVisible();

  await router.navigate({ params: { id: 2 }, to: '/c/$id' });
  await expect.element(attached).not.toBeInTheDocument();
  await router.navigate({ to: '/' });
  await expect.element(attached).toBeVisible();

  await screen.getByRole('button', { name: 'Send' }).click();
  await expect.poll(() => router.state.location.pathname).toBe('/c/1');
  await router.navigate({ to: '/' });

  await expect.element(screen.getByLabelText('Message')).toBeVisible();
  await expect.element(attached).not.toBeInTheDocument();
});

test('a chat is the same request until it starts or changes', async () => {
  const statuses = [500, 201, 500, 500, 201];

  const fetch = stubStart(() =>
    Response.json({ id: 1 }, { status: statuses.shift() })
  );

  const { client, screen } = await renderWithRouter(() => (
    <StartComposer background draft='scheduled' />
  ));

  const message = screen.getByLabelText('Message');

  const requests = () =>
    sent(fetch, 'POST').flatMap(([, , body]) =>
      typeof body === 'string' ? [JSON.parse(body).requestId] : []
    );

  const start = async (content: string) => {
    const before = requests().length;

    await message.fill(content);
    await message.click();
    await userEvent.keyboard('{Alt>}{Enter}{/Alt}');
    await expect.poll(() => requests().length).toBe(before + 1);
    await expect.poll(() => client.isMutating()).toBe(0);
  };

  await start('foo');
  await start('foo');
  await start('foo');
  await start('bar');
  await message.fill('');
  await start('bar');

  const ids = requests();

  expect(ids.map((id) => ids.indexOf(id))).toEqual([0, 0, 2, 3, 4]);
});
