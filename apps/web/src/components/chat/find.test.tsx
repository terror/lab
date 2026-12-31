import { FakeEventSource, renderWithRouter, stubFetch } from '@/test/helpers';
import { expect, test, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import '@/index.css';

import { Conversation } from './conversation';
import type { Arrival } from './find';

function entries(from: number, to: number) {
  return Array.from({ length: to - from + 1 }, (_, index) => ({
    conversationId: 1,
    data: { text: `foo ${from + index}` },
    id: from + index,
    kind: 'lab.message',
  }));
}

async function open(arrival?: Arrival) {
  vi.stubGlobal('EventSource', FakeEventSource);

  stubFetch(({ pathname, searchParams }) => {
    if (pathname.endsWith('/entries')) {
      return Response.json({ items: entries(1, 50).toReversed() });
    }

    if (pathname.endsWith('/matches')) {
      return Response.json(
        searchParams.get('q') === 'foo'
          ? { entries: [10, 40, 80], words: ['foo'] }
          : { entries: [], words: [] }
      );
    }

    return Response.json({
      forks: [],
      id: 1,
      models: [],
      people: [],
      projectId: null,
      projects: [],
    });
  });

  const { screen } = await renderWithRouter(() => (
    <div className='flex h-150 flex-col'>
      <Conversation arrival={arrival} id={1} />
    </div>
  ));

  await expect.poll(() => FakeEventSource.current).toBeDefined();

  FakeEventSource.current?.emit('value', {
    before: 50,
    conversation: { id: 1 },
    docs: {},
    entries: entries(51, 100),
  });

  return screen;
}

type Screen = Awaited<ReturnType<typeof open>>;

function placed(screen: Screen, text: string) {
  const viewport = screen.getByRole('region', { name: 'Transcript' }).element();

  const message = screen.getByText(text, { exact: true }).query();

  const range = new Range();

  if (message) {
    range.selectNodeContents(message);
  }

  return Math.round(
    range.getBoundingClientRect().top -
      viewport.getBoundingClientRect().top -
      viewport.clientHeight / 3
  );
}

function marked() {
  return ['found', 'found-current'].map((name) =>
    [...(CSS.highlights.get(name) ?? [])].map((range) =>
      range instanceof Range ? range.startContainer.textContent : undefined
    )
  );
}

test('a search result opens at its message, and the find bar steps through the rest', async () => {
  const screen = await open({ at: 10, q: 'foo' });

  await expect.element(screen.getByText('1 of 3')).toBeVisible();

  await expect.poll(() => placed(screen, 'foo 10')).toBe(0);

  expect(marked()).toEqual([['foo 40', 'foo 80'], ['foo 10']]);

  await screen.getByRole('button', { name: 'Next match' }).click();

  await expect.element(screen.getByText('2 of 3')).toBeVisible();

  await expect.poll(() => placed(screen, 'foo 40')).toBe(0);

  await screen.getByLabelText('Find in this chat').getByRole('textbox').click();

  await userEvent.keyboard('{Shift>}{Enter}{Enter}{/Shift}');

  await expect.element(screen.getByText('3 of 3')).toBeVisible();

  await userEvent.keyboard('{Escape}');

  await expect.element(screen.getByLabelText('Message')).toHaveFocus();

  expect([screen.getByRole('search').query(), marked()]).toEqual([
    null,
    [[], []],
  ]);
});

test('the find shortcut opens an empty bar that starts at the newest match', async () => {
  const screen = await open();

  await userEvent.keyboard('{Control>}f{/Control}');

  const field = screen.getByPlaceholder('Find in this chat…');

  await expect.element(field).toHaveFocus();

  await userEvent.keyboard('foo');

  await expect.element(screen.getByText('3 of 3')).toBeVisible();

  await field.fill('bar');

  await expect.element(screen.getByText('No matches')).toBeVisible();
});

test('the chat’s menu opens the find bar', async () => {
  await page.viewport(1200, 800);

  const screen = await open();

  await screen.getByRole('button', { name: /^Options for/ }).click();
  await screen.getByRole('menuitem', { name: 'Find in this chat' }).click();

  await expect
    .element(screen.getByPlaceholder('Find in this chat…'))
    .toHaveFocus();
});
