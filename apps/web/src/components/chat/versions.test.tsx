import {
  FakeEventSource,
  renderWithRouter,
  requestUrl,
  sent,
  stubFetch,
} from '@/test/helpers';
import '@/index.css';
import { expect, test, vi } from 'vitest';

import { Conversation } from './conversation';

const model = {
  contextWindow: 1_000,
  defaultLevel: 'off',
  id: 'foo',
  maker: 'bar',
  name: 'Foo',
  provider: 'bar',
  providerName: 'Bar',
  thinkingLevels: [],
};

async function open(
  forks: unknown[] = [],
  branch = async () => Response.json({ id: 2 }, { status: 201 })
) {
  vi.stubGlobal('EventSource', FakeEventSource);

  const fetch = stubFetch(({ pathname }) => {
    const responses: Record<string, () => Response | Promise<Response>> = {
      '/api/conversations/1': () =>
        Response.json({ forks, id: 1, projectId: null, running: false }),
      '/api/conversations/1/branches': branch,
      '/api/models': () => Response.json({ default: null, models: [model] }),
    };

    return responses[pathname]?.() ?? Response.json({});
  });

  fetch.mockClear();

  const { router, screen } = await renderWithRouter(() => (
    <Conversation id={1} />
  ));

  await expect.poll(() => FakeEventSource.current).toBeDefined();

  FakeEventSource.current?.emit('value', {
    conversation: { id: 1 },
    docs: {},
    entries: [
      {
        conversationId: 1,
        data: { text: 'foo' },
        id: 5,
        kind: 'lab.message',
        model: [{ content: 'foo', role: 'user', timestamp: 0 }],
      },
      {
        conversationId: 1,
        id: 7,
        kind: 'pi.assistant',
        model: [
          {
            content: [{ text: 'bar', type: 'text' }],
            model: 'foo',
            provider: 'bar',
            role: 'assistant',
            timestamp: 0,
          },
        ],
      },
      {
        conversationId: 1,
        id: 9,
        kind: 'pi.assistant',
        model: [
          {
            content: [{ text: 'baz', type: 'text' }],
            model: 'foo',
            provider: 'bar',
            role: 'assistant',
            timestamp: 0,
          },
        ],
      },
    ],
  });

  return { fetch, router, screen };
}

async function branched(
  act: (screen: Awaited<ReturnType<typeof open>>['screen']) => Promise<void>,
  body: object
) {
  const { fetch, router, screen } = await open();

  await act(screen);

  await expect.poll(() => router.state.location.pathname).toBe('/c/2');

  expect(
    fetch.mock.calls.flatMap(([input, init]) =>
      requestUrl(input).pathname.endsWith('/branches') &&
      typeof init?.body === 'string'
        ? [JSON.parse(init.body)]
        : []
    )
  ).toEqual([{ ...body, requestId: expect.any(String) }]);

  await screen.unmount();
}

test('messages and replies branch into a new chat', async () => {
  await branched(
    async (screen) => {
      await screen.getByRole('button', { name: 'Retry' }).click();
      await screen
        .getByRole('menuitem', { name: 'Try again with Foo' })
        .click();
    },
    { entryId: 7, kind: 'retry' }
  );

  await branched(
    async (screen) => {
      await screen.getByRole('button', { name: 'Retry' }).click();
      await screen.getByRole('menuitemradio', { name: /^Foo/ }).click();
    },
    {
      entryId: 7,
      kind: 'retry',
      model: { id: 'foo', provider: 'bar', thinkingLevel: 'off' },
    }
  );

  await branched(
    async (screen) => {
      await screen.getByRole('button', { name: 'Edit' }).click();

      const form = screen.getByRole('form', { name: 'Edit message' });

      await form.getByRole('textbox').fill('baz');
      await form.getByRole('button', { name: 'Send' }).click();
    },
    { content: 'baz', entryId: 5, kind: 'edit' }
  );

  await branched(
    async (screen) => {
      await screen.getByRole('button', { name: 'More' }).click();
      await screen.getByRole('menuitem', { name: 'Fork from here' }).click();
    },
    { entryId: 9, kind: 'fork' }
  );
});

test('a reply keeps its spinning retry button while it branches', async () => {
  const branch = Promise.withResolvers<Response>();

  const { fetch, screen } = await open([], () => branch.promise);

  const retry = screen.getByRole('button', { name: 'Retry' });
  const again = screen.getByRole('menuitem', { name: 'Try again with Foo' });

  await retry.click();
  await again.click();
  await retry.click();
  await again.click();

  await expect.element(retry).toBeVisible();

  expect({
    branches: fetch.mock.calls
      .map(([input]) => requestUrl(input).pathname)
      .filter((pathname) => pathname.endsWith('/branches')),
    spin: getComputedStyle(
      retry.element().querySelector('svg') ?? retry.element()
    ).animationName,
  }).toEqual({ branches: ['/api/conversations/1/branches'], spin: 'retry' });

  branch.resolve(Response.json({ id: 2 }, { status: 201 }));
});

test('a branch that arrives late leaves you where you went', async () => {
  const branch = Promise.withResolvers<Response>();

  const { fetch, router, screen } = await open([], () => branch.promise);

  await screen.getByRole('button', { name: 'Retry' }).click();
  await screen.getByRole('menuitem', { name: 'Try again with Foo' }).click();
  await router.navigate({ to: '/library' });

  const before = fetch.mock.calls.length;

  branch.resolve(Response.json({ id: 2 }, { status: 201 }));

  await expect.poll(() => fetch.mock.calls.length).toBeGreaterThan(before);

  expect(router.state.location.pathname).toBe('/library');
});

test('versions link the chats that branch at a message', async () => {
  const { screen } = await open([
    { after: null, chats: [3, 1] },
    { after: 5, chats: [1, 2] },
  ]);

  const versions = screen.getByRole('navigation', { name: 'Versions' });

  const message = versions.nth(0);
  const reply = versions.nth(1);

  await expect.element(message).toHaveTextContent('2 of 2');
  await expect.element(reply).toHaveTextContent('1 of 2');

  await expect
    .element(message.getByRole('link', { name: 'Previous version' }))
    .toHaveAttribute('href', '/c/3');
  await expect
    .element(reply.getByRole('link', { name: 'Next version' }))
    .toHaveAttribute('href', '/c/2');
  await expect
    .element(reply.getByRole('button', { name: 'Previous version' }))
    .toBeDisabled();
});

test('cancelling an edit gives focus back to Edit', async () => {
  const { screen } = await open();

  await screen.getByRole('button', { name: 'Edit' }).click();

  await screen
    .getByRole('form', { name: 'Edit message' })
    .getByRole('button', { name: 'Cancel' })
    .click();

  await expect
    .element(screen.getByRole('button', { name: 'Edit' }))
    .toHaveFocus();

  await screen.unmount();
});

test('an unfinished edit waits for you to come back and goes once it is sent', async () => {
  const first = await open();

  await first.screen.getByRole('button', { name: 'Edit' }).click();
  await first.screen
    .getByRole('form', { name: 'Edit message' })
    .getByRole('textbox')
    .fill('baz');
  await first.screen.unmount();

  const second = await open();

  const form = second.screen.getByRole('form', { name: 'Edit message' });

  await expect.element(form.getByRole('textbox')).toHaveValue('baz');

  await form.getByRole('button', { name: 'Send' }).click();
  await expect.poll(() => second.router.state.location.pathname).toBe('/c/2');
  await second.screen.unmount();

  const third = await open();

  await expect
    .element(third.screen.getByRole('button', { name: 'Edit' }))
    .toBeVisible();
});

test('a branch is the same request until it arrives', async () => {
  const statuses = [500, 201];

  const { fetch, router, screen } = await open([], async () =>
    Response.json({ id: 2 }, { status: statuses.shift() })
  );

  const requests = () =>
    sent(fetch, 'POST').flatMap(([, path, body]) =>
      path === '/api/conversations/1/branches' && typeof body === 'string'
        ? [JSON.parse(body).requestId]
        : []
    );

  const retry = async () => {
    await screen.getByRole('button', { name: 'Retry' }).click();
    await screen.getByRole('menuitem', { name: 'Try again with Foo' }).click();
  };

  await retry();
  await expect.poll(() => requests().length).toBe(1);
  await retry();
  await expect.poll(() => router.state.location.pathname).toBe('/c/2');

  const [first, ...rest] = requests();

  expect(first).toEqual(expect.any(String));
  expect(rest).toEqual([first]);
});
