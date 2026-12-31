import '@/index.css';
import { Conversation } from '@/components/chat/conversation';
import {
  FakeEventSource,
  drag,
  renderWithRouter,
  requestUrl,
  stubFetch,
  stubRequestId,
} from '@/test/helpers';
import { expect, test, vi } from 'vitest';
import { page } from 'vitest/browser';

const foo = { id: 'foo', image: null, name: 'foo' };
const bar = { id: 'bar', image: null, name: 'bar' };
const baz = { id: 'baz', image: null, name: 'baz' };

async function open(
  owned: boolean,
  shared: object | null = { owner: foo, people: [bar] }
) {
  await page.viewport(1024, 768);

  vi.stubGlobal('EventSource', FakeEventSource);

  const responses: Record<string, unknown> = {
    '/api/conversations/1': {
      forks: [],
      id: 1,
      owned,
      pinned: false,
      projectId: null,
      running: false,
      shared,
      title: 'qux',
    },
    '/api/conversations/people': { people: [bar, baz] },
    '/api/models': { default: null, models: [] },
  };

  const fetch = stubFetch(({ pathname }, init) =>
    pathname in responses && (init?.method ?? 'GET') === 'GET'
      ? Response.json(responses[pathname])
      : new Response(null, { status: 204 })
  );

  const { router, screen } = await renderWithRouter(
    () => <Conversation id={1} />,
    {
      path: '/c/1',
    }
  );

  await expect.poll(() => FakeEventSource.current).toBeDefined();

  FakeEventSource.current?.emit('value', {
    conversation: { id: 1 },
    docs: { 'pi.live': {} },
    entries: [
      {
        conversationId: 1,
        data: { text: 'corge' },
        id: 1,
        kind: 'lab.message',
        model: [{ content: 'corge', role: 'user', timestamp: 0 }],
      },
      {
        conversationId: 1,
        id: 2,
        kind: 'pi.assistant',
        model: [
          {
            content: [
              {
                text: '```card\nroot = Card([foo])\nfoo = Choices([Choice("grault")])\n```',
                type: 'text',
              },
            ],
            role: 'assistant',
            timestamp: 0,
          },
        ],
      },
    ],
  });

  await expect.element(screen.getByText('corge')).toBeVisible();

  const sent = () =>
    fetch.mock.calls
      .filter(([, init]) => (init?.method ?? 'GET') !== 'GET')
      .map(([input, init]) => [
        init?.method,
        requestUrl(input).pathname,
        init?.body,
      ])
      .filter(([, path]) => path !== '/api/conversations/1/read');

  return { router, screen, sent };
}

test('someone added to a shared chat can write in it but not manage it', async () => {
  const { router, screen, sent } = await open(false);

  await expect
    .element(screen.getByRole('textbox'))
    .toHaveAttribute('placeholder', 'Write a message…');

  const requestId = stubRequestId();

  await screen.getByRole('button', { name: 'grault' }).click();

  await expect
    .element(screen.getByRole('button', { name: 'Send' }))
    .toBeInTheDocument();

  expect(screen.getByRole('button', { name: 'Model' }).query()).toBeNull();

  await screen.getByRole('button', { name: 'Options for qux' }).click();

  expect(
    screen
      .getByRole('menuitem')
      .elements()
      .map(({ textContent }) => textContent)
  ).toEqual(['Find in this chat', 'People', 'Leave chat']);

  await screen.getByRole('menuitem', { name: 'Leave chat' }).click();
  await screen.getByRole('button', { name: 'Leave chat' }).click();

  await expect.poll(sent).toEqual([
    [
      'POST',
      '/api/conversations/1/messages',
      JSON.stringify({
        attachments: [],
        content: '@Lab grault',
        requestId,
        steer: true,
      }),
    ],
    ['POST', '/api/conversations/1/leave', undefined],
  ]);
  await expect.poll(() => router.state.location.pathname).toBe('/');
});

test('files dropped on a shared chat are attached for anyone in it', async () => {
  const { screen } = await open(false);

  await expect.element(screen.getByRole('textbox')).toBeVisible();

  drag('drop', screen.getByText('corge').element(), 'foo.txt');

  await expect
    .element(screen.getByRole('button', { name: 'Remove foo.txt' }))
    .toBeVisible();
});

test('the owner chooses who is in a shared chat in a dialog that fades out whole', async () => {
  const { screen, sent } = await open(true);

  await expect.element(screen.getByRole('textbox')).toBeVisible();

  expect(screen.getByRole('button', { name: 'Edit' }).query()).toBeNull();

  await screen.getByRole('button', { name: 'People in this chat' }).click();

  const dialog = screen.getByRole('dialog').element();

  await expect
    .element(screen.getByRole('checkbox', { name: 'bar' }))
    .toBeChecked();

  await screen.getByRole('checkbox', { name: 'bar' }).click();
  await screen.getByRole('checkbox', { name: 'baz' }).click();
  await screen.getByRole('button', { name: 'Save' }).click();

  await expect
    .poll(sent)
    .toEqual([
      [
        'PUT',
        '/api/conversations/1/people',
        JSON.stringify({ people: ['baz'] }),
      ],
    ]);
  await expect.element(screen.getByRole('dialog')).not.toBeInTheDocument();

  expect(dialog.querySelector('h2')?.textContent).toBe('People in this chat');
});

test('the owner of a private chat shares it with the people chosen', async () => {
  const { router, screen, sent } = await open(true, null);

  await screen.getByRole('button', { name: 'Options for qux' }).click();
  await screen.getByRole('menuitem', { name: 'Share' }).click();

  const share = screen.getByRole('dialog').getByRole('button', {
    name: 'Share',
  });

  await expect.element(share).toBeDisabled();

  await screen.getByRole('checkbox', { name: 'bar' }).click();
  await share.click();

  await expect
    .poll(sent)
    .toEqual([
      [
        'PUT',
        '/api/conversations/1/people',
        JSON.stringify({ people: ['bar'] }),
      ],
    ]);
  await expect.element(screen.getByRole('dialog')).not.toBeInTheDocument();

  expect(router.state.location.pathname).toBe('/c/1');
});

test('sharing a chat stops when you leave the page', async () => {
  const { router, screen } = await open(true, null);

  await screen.getByRole('button', { name: 'Options for qux' }).click();
  await screen.getByRole('menuitem', { name: 'Share' }).click();

  const dialog = screen.getByRole('dialog', { name: 'Share this chat' });

  await expect.element(dialog).toBeVisible();

  router.history.push('/foo');

  await expect.element(dialog).not.toBeInTheDocument();
});
