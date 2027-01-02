import '@/index.css';
import { ChatHeader } from '@/components/chat/chat-header';
import { Button } from '@/components/ui/button';
import { Toaster } from '@/components/ui/sonner';
import { chatKeys } from '@/lib/data/conversations';
import { projectsQueryOptions } from '@/lib/data/projects';
import {
  listedChat,
  renderWithRouter,
  sent,
  stubFetch,
  stubRequestId,
} from '@/test/helpers';
import type { ListedActivity } from '@lab/protocol/activity';
import { useQuery } from '@tanstack/react-query';
import { type ComponentProps, useState } from 'react';
import { expect, test } from 'vitest';
import { render } from 'vitest-browser-react';
import { userEvent } from 'vitest/browser';

import { ConversationItem } from './conversation-item';

const chat = { ...listedChat(1, 'foo'), owned: true, shared: false };

function renderItem(
  change: Partial<ComponentProps<typeof ConversationItem>['conversation']> = {}
) {
  return renderWithRouter(() => (
    <ul>
      <ConversationItem
        conversation={{ ...chat, ...change }}
        selected={false}
      />
    </ul>
  ));
}

async function row(activity: ListedActivity, selected = false) {
  const { screen } = await renderWithRouter(() => (
    <ul>
      <ConversationItem
        conversation={{ ...chat, activity }}
        selected={selected}
      />
    </ul>
  ));

  const link = screen.getByRole('link', { name: /^foo/ });

  await expect.element(link).toHaveAttribute('href', '/c/1');

  const mark = document
    .querySelector('[data-slot=list-row-status] > [data-slot]')
    ?.getAttribute('data-slot');

  const text = link.element().textContent;

  const words = link.element().lastElementChild?.getBoundingClientRect();

  const seen = (words?.width ?? 0) > 1 && link.element().childElementCount > 1;

  await screen.unmount();

  return [text, mark, seen];
}

test('chat rows show and name what each chat is doing', async () => {
  expect([
    await row('idle'),
    await row('running'),
    await row('waiting'),
    await row('unread'),
    await row('unread', true),
  ]).toEqual([
    ['foo', undefined, false],
    ['fooRunning', 'live-mark', false],
    ['fooNeeds you', 'dot', true],
    ['fooUnread', 'dot', false],
    ['foo', undefined, false],
  ]);
});

function Naming() {
  const [title, setTitle] = useState<string | null>(null);

  return (
    <>
      <Button onClick={() => setTitle('foo bar baz')}>qux</Button>
      <ul>
        <ConversationItem conversation={{ ...chat, title }} selected={false} />
      </ul>
    </>
  );
}

test('a chat’s first title fades in word by word with a yellow wash', async () => {
  const { screen } = await renderWithRouter(Naming);

  await screen.getByRole('button', { name: 'qux' }).click();

  const link = screen.getByRole('link', { name: 'foo bar baz' });

  await expect.element(link).toBeVisible();

  const words = [...link.element().querySelectorAll('span > span')].map(
    (word) => [word.textContent, getComputedStyle(word).animationDelay]
  );

  expect({
    row: getComputedStyle(link.element().closest('li') ?? document.body)
      .animationName,
    words,
  }).toEqual({
    row: 'title-wash',
    words: [
      ['foo', '0s'],
      ['bar', '0.03s'],
      ['baz', '0.06s'],
    ],
  });
});

function Finishing() {
  const [activity, setActivity] = useState<ListedActivity>('running');

  return (
    <>
      <Button onClick={() => setActivity('unread')}>qux</Button>
      <ul>
        {[1, 2, 3, 4, 5, 6, 7].map((id) => (
          <ConversationItem
            key={id}
            conversation={{ ...chat, activity, id }}
            selected={false}
          />
        ))}
      </ul>
    </>
  );
}

function marks() {
  return [
    ...document.querySelectorAll<HTMLElement>(
      '[data-slot=list-row-status] > [data-slot]'
    ),
  ].map((mark) => [
    mark.dataset.slot,
    mark.dataset.state,
    mark.style.getPropertyValue('--live-mark-delay'),
  ]);
}

test('chats that finish in the background hand their marks over to dots, six at a time', async () => {
  const { screen } = await renderWithRouter(Finishing);

  const seen: ReturnType<typeof marks>[] = [];

  const observer = new MutationObserver(() => seen.push(marks()));

  observer.observe(document.body, {
    attributes: true,
    childList: true,
    subtree: true,
  });

  await screen.getByRole('button', { name: 'qux' }).click();

  await expect
    .poll(marks, { timeout: 5_000 })
    .toEqual(Array.from({ length: 7 }, () => ['dot', undefined, '']));

  observer.disconnect();

  expect(
    seen.find((rows) => rows.some(([, state]) => state === 'handoff'))
  ).toEqual([
    ['live-mark', 'handoff', '0s'],
    ['live-mark', 'handoff', '0.03s'],
    ['live-mark', 'handoff', '0.06s'],
    ['live-mark', 'handoff', '0.09s'],
    ['live-mark', 'handoff', '0.12s'],
    ['live-mark', 'handoff', '0.15s'],
    ['dot', undefined, ''],
  ]);
});

test('leaving a rename returns focus to the chat’s options', async () => {
  stubFetch(() => new Response(null, { status: 204 }));

  const { screen } = await renderItem();

  await screen.getByRole('button', { name: 'Options for foo' }).click();
  await screen.getByRole('menuitem', { name: 'Rename' }).click();

  await expect
    .element(screen.getByRole('textbox', { name: 'Chat title' }))
    .toHaveFocus();

  await userEvent.keyboard('{Escape}');

  await expect
    .element(screen.getByRole('button', { name: 'Options for foo' }))
    .toHaveFocus();
});

function names() {
  return [
    document.querySelector('h1')?.textContent,
    document.querySelector('li a')?.textContent,
  ];
}

test('a new name shows at once and goes back if it can’t be saved', async () => {
  const saved = Promise.withResolvers<Response>();

  stubFetch((_, init) =>
    init?.method === 'PATCH'
      ? saved.promise
      : Response.json({ ...chat, projects: [] })
  );

  const { screen } = await renderWithRouter(() => (
    <>
      <ChatHeader id={1} />
      <ul>
        <ConversationItem conversation={chat} selected={false} />
      </ul>
    </>
  ));

  await expect.poll(names).toEqual(['foo', 'foo']);

  await screen.getByRole('button', { name: 'Options for foo' }).click();
  await screen.getByRole('menuitem', { name: 'Rename' }).click();

  const field = screen.getByRole('textbox', { name: 'Chat title' });

  await expect.element(field).toHaveAttribute('maxlength', '200');

  await field.fill('bar');
  await userEvent.keyboard('{Enter}');

  await expect.poll(names).toEqual(['bar', 'bar']);

  saved.resolve(Response.json({ error: 'baz' }, { status: 500 }));

  await expect.poll(names).toEqual(['foo', 'foo']);
});

test('undoing an undone move puts the chat back in the project', async () => {
  const fetch = stubFetch(({ pathname }) => {
    if (pathname === '/api/projects') {
      return Response.json({
        projects: [{ chats: 0, id: 7, instructions: '', name: 'bar' }],
      });
    }

    return new Response(null, { status: 204 });
  });

  const toasts = await render(<Toaster />);

  const { screen } = await renderItem();

  await screen.getByRole('button', { name: 'Options for foo' }).click();
  await screen.getByRole('menuitem', { name: 'Move to project' }).click();
  await screen.getByRole('menuitem', { name: 'bar' }).click();

  const undo = (text: string) =>
    toasts
      .getByRole('listitem')
      .filter({ hasText: text })
      .getByRole('button', { name: 'Undo' })
      .click();

  await expect.element(toasts.getByText('Moved to bar.')).toBeVisible();

  await screen.unmount();

  await undo('Moved to bar.');

  await expect.element(toasts.getByText('Removed from project.')).toBeVisible();

  await undo('Removed from project.');

  await expect
    .poll(() => sent(fetch, 'PATCH'))
    .toEqual([
      ['PATCH', '/api/conversations/1', JSON.stringify({ projectId: 7 })],
      ['PATCH', '/api/conversations/1', JSON.stringify({ projectId: null })],
      ['PATCH', '/api/conversations/1', JSON.stringify({ projectId: 7 })],
    ]);
});

type Landing = 'leaves' | 'moves' | 'stays';

function Pinning({ landing }: { landing: Landing }) {
  const { data } = useQuery({
    queryKey: [...chatKeys.lists, 'foo'],
    queryFn: async () => pinned,
  });

  const item = (
    <ConversationItem
      conversation={{ ...chat, pinned: data ?? false, projectId: 7 }}
      selected={false}
    />
  );

  const lists = {
    leaves: [false, data === false],
    moves: [data === true, data === false],
    stays: [data === true, true],
  }[landing];

  return (
    <>
      <Button data-project-row={7}>bar</Button>
      {lists.map((shown, index) => (
        <ul key={index}>{shown && item}</ul>
      ))}
    </>
  );
}

let pinned = false;

function focusedPlace() {
  const active = document.activeElement;

  const place =
    active?.closest('ul') ?? active?.closest('[data-project-row]') ?? active;

  return [...document.querySelectorAll('[data-project-row], ul')].indexOf(
    place ?? document.body
  );
}

test.each([
  { landing: 'moves', place: 1, rows: 1 },
  { landing: 'stays', place: 2, rows: 2 },
  { landing: 'leaves', place: 0, rows: 0 },
] as const)(
  'pinning a chat whose row $landing keeps focus on it or its project',
  async ({ landing, place, rows }) => {
    pinned = false;

    stubFetch((_, init) => {
      pinned ||= init?.method === 'PATCH';
      return new Response(null, { status: 204 });
    });

    const { screen } = await renderWithRouter(() => (
      <Pinning landing={landing} />
    ));

    screen.getByRole('button', { name: 'Options for foo' }).element().focus();

    await userEvent.keyboard('{Enter}');

    const pin = screen.getByRole('menuitem', { name: 'Pin' });

    await expect.element(pin).toHaveFocus();

    await userEvent.keyboard('{Enter}');

    await expect.poll(() => pinned).toBe(true);
    await expect.element(pin).not.toBeInTheDocument();
    await expect.poll(() => document.querySelectorAll('li').length).toBe(rows);
    await expect.poll(focusedPlace).toBe(place);
  }
);

test('a shared chat offers its people wherever it is listed', async () => {
  stubFetch(() => new Response(null, { status: 204 }));

  const { screen } = await renderItem({ pinned: true, shared: true });

  await screen.getByRole('button', { name: 'Options for foo' }).click();

  await expect
    .element(screen.getByRole('menuitem', { name: 'People' }))
    .toBeVisible();
});

test('a chat can be forked from its menu unless it is shared', async () => {
  const fetch = stubFetch((_, init) =>
    init?.method === 'POST'
      ? Response.json({ id: 2 })
      : new Response(null, { status: 204 })
  );

  const requestId = stubRequestId();

  const { router, screen } = await renderItem();

  await screen.getByRole('button', { name: 'Options for foo' }).click();
  await screen.getByRole('menuitem', { name: 'Fork chat' }).click();

  await expect.poll(() => router.state.location.pathname).toBe('/c/2');

  expect(sent(fetch, 'POST')).toEqual([
    [
      'POST',
      '/api/conversations/1/branches',
      JSON.stringify({ kind: 'fork', requestId }),
    ],
  ]);

  await screen.unmount();

  const { screen: shared } = await renderItem({ shared: true });

  await shared.getByRole('button', { name: 'Options for foo' }).click();

  await expect
    .element(shared.getByRole('menuitem', { name: 'Fork chat' }))
    .not.toBeInTheDocument();
});

async function visited(then: string) {
  const deleted = Promise.withResolvers<Response>();

  const fetch = stubFetch(() => deleted.promise);

  const { router, screen } = await renderWithRouter(
    () => (
      <ul>
        <ConversationItem conversation={chat} selected />
        <Toaster />
      </ul>
    ),
    { path: '/c/1' }
  );

  await screen.getByRole('button', { name: 'Options for foo' }).click();
  await screen.getByRole('menuitem', { name: 'Delete' }).click();
  await expect
    .poll(() => fetch.mock.calls.some(([, init]) => init?.method === 'DELETE'))
    .toBe(true);
  await router.navigate({ href: then });

  deleted.resolve(new Response(null, { status: 204 }));

  await expect.element(screen.getByText('Chat moved to Trash.')).toBeVisible();

  const { pathname } = router.state.location;

  await screen.getByRole('button', { name: 'Dismiss' }).click();
  await expect
    .element(screen.getByText('Chat moved to Trash.'))
    .not.toBeInTheDocument();
  await screen.unmount();

  return pathname;
}

test('deleting a chat only leaves the page if you are still on it', async () => {
  expect([await visited('/c/1'), await visited('/c/2')]).toEqual(['/', '/c/2']);
});

async function options() {
  const { client, screen } = await renderItem({ projectId: 7 });

  const menu = screen.getByRole('button', { name: 'Options for foo' });

  await menu.click();

  return { client, menu, screen };
}

test('deleting a chat refreshes the project counts', async () => {
  stubFetch(() => new Response(null, { status: 204 }));

  const { client, screen } = await options();

  const { queryKey } = projectsQueryOptions;

  client.setQueryData(queryKey, { projects: [] });

  await screen.getByRole('menuitem', { name: 'Delete' }).click();

  await expect
    .poll(() => client.getQueryState(queryKey)?.isInvalidated)
    .toBe(true);
});

test('renaming a chat while it is being pinned keeps it pinned', async () => {
  stubFetch(() => new Promise(() => undefined));

  const { menu, screen } = await options();

  await screen.getByRole('menuitem', { name: 'Pin' }).click();
  await menu.click();
  await screen.getByRole('menuitem', { name: 'Rename' }).click();
  await screen.getByRole('textbox', { name: 'Chat title' }).fill('bar');
  await userEvent.keyboard('{Enter}');
  await screen.getByRole('button', { name: 'Options for bar' }).click();

  await expect
    .element(screen.getByRole('menuitem', { name: 'Unpin' }))
    .toBeVisible();
});

test('a chat can be marked unread and read again, unless it is running', async () => {
  const fetch = stubFetch(() => new Response(null, { status: 204 }));

  const mark = async (activity: ListedActivity, name: string) => {
    const { screen } = await renderItem({ activity });

    await screen.getByRole('button', { name: 'Options for foo' }).click();
    await screen.getByRole('menuitem', { name }).click();
    await screen.unmount();
  };

  await mark('idle', 'Mark as unread');
  await mark('unread', 'Mark as read');

  await expect
    .poll(() => sent(fetch, 'POST').map(([, path]) => path))
    .toEqual(['/api/conversations/1/unread', '/api/conversations/1/read']);

  const { screen } = await renderItem({ activity: 'running' });

  await screen.getByRole('button', { name: 'Options for foo' }).click();

  await expect
    .element(screen.getByRole('menuitem', { name: 'Rename' }))
    .toBeVisible();
  await expect
    .element(screen.getByRole('menuitem', { name: /^Mark/ }))
    .not.toBeInTheDocument();
});
