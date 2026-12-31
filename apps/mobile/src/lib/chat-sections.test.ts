import { expect, test } from 'bun:test';

import { type ListItem, type ListedChat, chatSections } from './chat-sections';

const chat = (id: number, pinned = false): ListedChat => ({
  activity: 'idle',
  id,
  pinned,
  title: null,
});

const outline = (items: ListItem[]) =>
  items.map((item) => (item.kind === 'chat' ? item.chat.id : item.title));

test('each chat is listed once, in the first section it belongs to', () => {
  const items = chatSections({
    all: [chat(1), chat(2, true), chat(3)],
    pinned: [chat(2, true)],
    shared: [
      { ...chat(3), owned: true },
      { ...chat(9), owned: false },
    ],
  });

  expect(outline(items)).toEqual(['Pinned', 2, 'Shared', 3, 9, 'Recents', 1]);
});

test('someone else’s chat can’t be changed', () => {
  const [, theirs] = chatSections({
    all: [],
    pinned: [],
    shared: [{ ...chat(9), owned: false }],
  });

  expect(theirs).toMatchObject({ chat: { id: 9, pinned: undefined } });
});

test('a plain list needs no headings', () => {
  expect(
    outline(chatSections({ all: [chat(1), chat(2)], pinned: [], shared: [] }))
  ).toEqual([1, 2]);
});
