import {
  FakeEventSource,
  drag,
  renderWithRouter,
  sent,
  stubFetch,
  stubRequestId,
} from '@/test/helpers';
import { useNavigate, useSearch } from '@tanstack/react-router';
import { expect, test, vi } from 'vitest';
import { page } from 'vitest/browser';
import '@/index.css';

import { Conversation } from './conversation';

function message(id: number, role: 'assistant' | 'user', text: string) {
  return {
    conversationId: 1,
    id,
    kind: `pi.${role}`,
    model: [{ content: [{ text, type: 'text' }], role, timestamp: 0 }],
  };
}

const main = [message(1, 'user', 'foo'), message(3, 'assistant', 'bar baz')];

const aside = [
  ...main,
  message(5, 'user', '> baz\n\nqux'),
  message(7, 'assistant', 'quux'),
];

const origin = { after: 3, chat: { id: 1, title: 'foo' }, kind: 'side' };

async function show(id: number, entries: unknown[]) {
  await expect
    .poll(() => String(FakeEventSource.current?.url))
    .toBe(`${window.location.origin}/api/conversations/${id}/events`);

  FakeEventSource.current?.emit('value', {
    conversation: { id },
    docs: {},
    entries,
  });
}

function Chat({ id }: { id: number }) {
  const { side } = useSearch({ strict: false });
  const navigate = useNavigate();

  return (
    <Conversation
      id={id}
      onSide={(next) =>
        setTimeout(() => void navigate({ search: { side: next }, to: '.' }), 50)
      }
      side={side}
    />
  );
}

async function open(id: number, entries: unknown[], sides: object[] = []) {
  await page.viewport(1200, 800);

  vi.stubGlobal('EventSource', FakeEventSource);

  const fetch = stubFetch(async ({ pathname }, init) => {
    if (pathname === '/api/conversations/2') {
      await new Promise((resolve) => setTimeout(resolve, 200));
    }

    if (pathname === '/api/conversations/6') {
      return new Response(null, { status: 500 });
    }

    if (init?.method === 'POST') {
      return Response.json({ id: 2 });
    }

    if (init?.method === 'PATCH') {
      return new Response(null, { status: 204 });
    }

    const replies: Record<string, object> = {
      '/api/conversations/1': { forks: [], id: 1, sides },
      '/api/conversations/2': { forks: [], id: 2, origin, sides: [] },
      '/api/conversations/2/view': {
        view: { conversation: { id: 2 }, docs: {}, entries: [] },
      },
      '/api/conversations/4': { forks: [], id: 4, origin, sides: [] },
    };

    return Response.json(
      replies[pathname] ?? { default: null, models: [], skills: [] }
    );
  });

  const { router, screen } = await renderWithRouter(() => <Chat id={id} />);

  await show(id, entries);

  return { fetch, router, screen };
}

test('a side chat starts beside the chat with what it is about', async () => {
  const requestId = stubRequestId();

  const { fetch, screen } = await open(1, main);

  await expect.element(screen.getByText('bar baz')).toBeVisible();

  const text = screen.getByText('bar baz').element().firstChild!;

  window.getSelection()?.setBaseAndExtent(text, 4, text, 7);

  const start = screen
    .getByRole('toolbar', { name: 'Selected text' })
    .getByRole('button', { name: 'Side chat' });

  await expect.element(start).toBeInTheDocument();

  start.element().dispatchEvent(new MouseEvent('click', { bubbles: true }));

  const pane = screen.getByRole('region', { name: 'Side chat' });

  await expect.element(pane.getByLabelText('Quotes')).toHaveTextContent('baz');

  expect(CSS.highlights.get('quoted')?.size).toBe(1);

  drag('drop', pane.element().querySelector('header')!, 'corge.txt');

  await expect
    .element(screen.getByRole('button', { name: 'Remove corge.txt' }))
    .toBeVisible();

  await pane.getByRole('button', { name: 'Remove corge.txt' }).click();

  await pane.getByRole('textbox', { name: 'Message' }).fill('qux');

  const beside = vi.fn();

  const observer = new MutationObserver(() =>
    beside(document.querySelector('[aria-label="Side chat"]') !== null)
  );

  observer.observe(document.body, { childList: true, subtree: true });

  await pane.getByRole('button', { name: 'Send' }).click();

  await expect
    .element(pane.getByLabelText('Side chat transcript'))
    .toBeVisible();

  observer.disconnect();

  expect(beside).not.toHaveBeenCalledWith(false);

  await show(2, aside);

  await expect.element(pane.getByText('quux')).toBeVisible();

  expect(pane.getByText('bar baz').elements()).toEqual([]);

  expect(
    sent(fetch, 'POST').find(
      ([, path]) => path === '/api/conversations/1/branches'
    )
  ).toEqual([
    'POST',
    '/api/conversations/1/branches',
    JSON.stringify({
      attachments: [],
      content: '> baz\n\nqux',
      entryId: 3,
      kind: 'side',
      requestId,
    }),
  ]);
});

test('a side chat from an answer’s menu is ready to type in', async () => {
  const { screen } = await open(1, main);

  await screen.getByRole('button', { name: 'More' }).click();
  await screen.getByRole('menuitem', { name: 'Side chat' }).click();

  await expect.element(screen.getByRole('menu')).not.toBeInTheDocument();

  await expect
    .element(
      screen
        .getByRole('region', { name: 'Side chat' })
        .getByRole('textbox', { name: 'Message' })
    )
    .toHaveFocus();
});

test('/ in a chat starts a side chat about nothing in particular', async () => {
  const { screen } = await open(1, main);

  await expect.element(screen.getByText('bar baz')).toBeVisible();
  await screen.getByLabelText('Message').fill('/side');
  await screen.getByRole('option', { name: /^Ask on the side/ }).click();

  const pane = screen.getByRole('region', { name: 'Side chat' });

  await expect
    .element(pane.getByRole('textbox', { name: 'Message' }))
    .toHaveFocus();

  expect(pane.getByLabelText('Quotes').elements()).toEqual([]);
});

test('going back from a new side chat shows the one that was open', async () => {
  const { router, screen } = await open(1, main, [
    { after: 3, id: 2, title: 'qux' },
  ]);

  await screen
    .getByRole('list', { name: 'Side chats' })
    .getByRole('button', { name: 'qux' })
    .click();

  const kept = screen.getByRole('button', { name: 'Open as its own chat' });

  await expect.element(kept).toBeVisible();

  await screen.getByRole('button', { name: 'More' }).click();
  await screen.getByRole('menuitem', { name: 'Side chat' }).click();

  await expect.poll(() => router.state.location.search).toEqual({});
  await expect.element(kept).not.toBeInTheDocument();

  router.history.back();

  await expect.element(kept).toBeVisible();
});

test('side chats stay under their answer and can move out of it', async () => {
  const { fetch, router, screen } = await open(1, main, [
    { after: 3, id: 2, title: 'qux' },
    { after: 3, id: 4, title: 'corge' },
  ]);

  await screen
    .getByRole('list', { name: 'Side chats' })
    .getByRole('button', { name: 'qux' })
    .click();

  const pane = screen.getByRole('region', { name: 'Side chat' });

  await expect.element(pane.getByText('1 of 2')).toBeVisible();

  await show(2, aside);

  await pane.getByRole('button', { name: 'Quote in main chat' }).click();

  await expect
    .element(screen.getByRole('list', { name: 'Quotes' }))
    .toHaveTextContent('quux');

  await pane.getByRole('button', { name: 'Next side chat' }).click();
  await expect.element(pane.getByText('2 of 2')).toBeVisible();
  await pane.getByRole('button', { name: 'Next side chat' }).click();
  await expect.element(pane.getByText('1 of 2')).toBeVisible();
  await pane.getByRole('button', { name: 'Open as its own chat' }).click();

  await expect.poll(() => router.state.location.pathname).toBe('/c/2');

  expect(sent(fetch, 'PATCH')).toEqual([
    ['PATCH', '/api/conversations/2', '{"aside":false}'],
  ]);
});

test('a side chat that doesn’t load offers to try again', async () => {
  const { screen } = await open(1, main, [{ after: 3, id: 6, title: 'qux' }]);

  await screen
    .getByRole('list', { name: 'Side chats' })
    .getByRole('button', { name: 'qux' })
    .click();

  await expect
    .element(screen.getByRole('alert'))
    .toHaveTextContent(
      'Couldn’t load this chatCheck your connection and try again.Retry'
    );
});

test('a side chat as its own chat shows only what was said in it', async () => {
  const { screen } = await open(2, aside);

  await expect.element(screen.getByText('quux')).toBeVisible();

  const text = screen.getByLabelText('Transcript').element().textContent;

  expect(text).toMatch(/^Side chat of foobazqux/);
});
