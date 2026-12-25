import { TooltipProvider } from '@/components/ui/tooltip';
import { renderWithQuery, requestUrl, stubFetch } from '@/test/helpers';
import { onlineManager } from '@tanstack/react-query';
import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '@tanstack/react-router';
import { afterEach, expect, test, vi } from 'vitest';
import { userEvent } from 'vitest/browser';

import { StartComposer } from './start-composer';

afterEach(() => {
  delete window.ReactNativeWebView;
});

test('what the phone shares joins the draft', async () => {
  stubFetch(() => Response.json({ default: null, models: [] }));

  const postMessage = vi.fn();

  window.ReactNativeWebView = { postMessage };

  const router = createRouter({
    history: createMemoryHistory(),
    routeTree: createRootRoute({
      component: () => (
        <TooltipProvider>
          <StartComposer draft='new' />
        </TooltipProvider>
      ),
    }),
  });

  const { screen } = await renderWithQuery(<RouterProvider router={router} />);

  const message = screen.getByLabelText('Message');

  await message.fill('foo');

  await expect
    .poll(() => postMessage.mock.calls)
    .toEqual([[JSON.stringify({ type: 'composing' })]]);

  window.dispatchEvent(
    new CustomEvent('lab:shared', {
      detail: JSON.stringify({
        files: [{ data: btoa('baz'), mimeType: 'text/plain', name: 'baz.txt' }],
        text: 'bar',
      }),
    })
  );

  await expect.element(message).toHaveValue('foo\n\nbar');
  await expect.element(screen.getByText('baz.txt')).toBeVisible();
});

test('starting a chat sends the prompt and clears the draft', async () => {
  const fetch = stubFetch(({ pathname }, init) =>
    pathname === '/api/conversations' && init?.method === 'POST'
      ? Response.json({ id: 1 }, { status: 201 })
      : Response.json({ default: null, models: [] })
  );

  const rootRoute = createRootRoute();

  const router = createRouter({
    history: createMemoryHistory(),
    routeTree: rootRoute.addChildren([
      createRoute({
        component: () => (
          <TooltipProvider>
            <StartComposer
              draft='scheduled'
              prompt={(content) => `bar ${content}`}
            />
          </TooltipProvider>
        ),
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

  await screen.getByLabelText('Message').fill('foo');
  await screen.getByLabelText('Message').click();
  await userEvent.keyboard('{Enter}');

  await expect.poll(() => router.state.location.pathname).toBe('/c/1');

  const [, init] =
    fetch.mock.calls.find(
      ([input, request]) =>
        request?.method === 'POST' &&
        requestUrl(input).pathname === '/api/conversations'
    ) ?? [];

  expect(typeof init?.body === 'string' && JSON.parse(init.body).content).toBe(
    'bar foo'
  );

  await expect
    .poll(() => window.localStorage.getItem('lab:foo:draft:scheduled'))
    .toBeNull();
});

test('a chat started offline says so and starts once Lab is back online', async ({
  onTestFinished,
}) => {
  onTestFinished(() => onlineManager.setOnline(true));

  const fetch = stubFetch(({ pathname }, init) =>
    pathname === '/api/conversations' && init?.method === 'POST'
      ? Response.json({ id: 1 }, { status: 201 })
      : Response.json({ default: null, models: [] })
  );

  const router = createRouter({
    history: createMemoryHistory(),
    routeTree: createRootRoute({
      component: () => (
        <TooltipProvider>
          <StartComposer draft='new' />
        </TooltipProvider>
      ),
    }),
  });

  const { screen } = await renderWithQuery(<RouterProvider router={router} />);

  await screen.getByLabelText('Message').fill('foo');

  onlineManager.setOnline(false);

  await screen.getByRole('button', { name: 'Send' }).click();

  const status = screen.getByText(
    'You’re offline. Lab will send this when you’re back.'
  );

  await expect.element(status).toBeVisible();

  const started = () =>
    fetch.mock.calls.filter(([, init]) => init?.method === 'POST').length;

  const before = started();

  onlineManager.setOnline(true);

  await expect.element(status).not.toBeInTheDocument();
  await expect.poll(started).toBe(1);

  expect(before).toBe(0);
});

test('option-enter or the menu starts a chat in the background and stays on the page', async () => {
  const fetch = stubFetch(({ pathname }, init) =>
    pathname === '/api/conversations' && init?.method === 'POST'
      ? Response.json({ id: 1 }, { status: 201 })
      : Response.json({ default: null, models: [] })
  );

  const rootRoute = createRootRoute();

  const router = createRouter({
    history: createMemoryHistory(),
    routeTree: rootRoute.addChildren([
      createRoute({
        component: () => (
          <TooltipProvider>
            <StartComposer background draft='scheduled' />
          </TooltipProvider>
        ),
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

  const message = screen.getByLabelText('Message');

  const started = () =>
    fetch.mock.calls
      .filter(
        ([input, request]) =>
          request?.method === 'POST' &&
          requestUrl(input).pathname === '/api/conversations'
      )
      .map(
        ([, request]) =>
          typeof request?.body === 'string' && JSON.parse(request.body).content
      );

  await message.fill('foo');
  await message.click();
  await userEvent.keyboard('{Alt>}{Enter}{/Alt}');

  await expect.element(message).toHaveValue('');

  await message.fill('bar');
  await screen.getByRole('button', { name: 'Add photos and files' }).click();
  await screen.getByRole('menuitem', { name: /^Start in background/ }).click();

  await expect.element(message).toHaveValue('');

  expect([started(), router.state.location.pathname]).toEqual([
    ['foo', 'bar'],
    '/',
  ]);
});

test('what you type while a chat starts in the background stays', async () => {
  const started = Promise.withResolvers<Response>();

  stubFetch(({ pathname }, init) =>
    pathname === '/api/conversations' && init?.method === 'POST'
      ? started.promise
      : Response.json({ default: null, models: [] })
  );

  const router = createRouter({
    history: createMemoryHistory(),
    routeTree: createRootRoute({
      component: () => (
        <TooltipProvider>
          <StartComposer background draft='scheduled' />
        </TooltipProvider>
      ),
    }),
  });

  const { client, screen } = await renderWithQuery(
    <RouterProvider router={router} />
  );

  const message = screen.getByLabelText('Message');

  await message.fill('foo');
  await message.click();
  await userEvent.keyboard('{Alt>}{Enter}{/Alt}');
  await message.fill('bar');

  started.resolve(Response.json({ id: 1 }, { status: 201 }));

  await expect.poll(() => client.isMutating()).toBe(0);
  await expect.element(message).toHaveValue('bar');
});
