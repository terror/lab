import type { SavedMemory } from '@/lib/data/memory';
import { expect, test } from 'vitest';

import { groupMemories, matchNote, searchMemories } from './memory-groups';

function memory(id: string, fields: object = {}): SavedMemory {
  return { chat: null, createdAt: 0, id, project: null, text: id, ...fields };
}

function at(month: number, day: number) {
  return new Date(2026, month, day).getTime();
}

function rows(...names: string[]) {
  return names.map((name) => [name, [name], undefined]);
}

function shape(...args: Parameters<typeof groupMemories>) {
  const { groups, rest } = groupMemories(...args);

  return {
    groups: groups.map(({ all, memories, title }) => [
      title,
      memories.map(({ id }) => id),
      all,
    ]),
    rest: rest.map(({ title }) => title),
  };
}

test('memories for every chat are grouped by when they last changed', () => {
  const now = new Date(2026, 5, 20);

  expect(
    shape(
      [
        memory('foo', { createdAt: at(0, 1), updatedAt: at(5, 20) }),
        memory('bar', { createdAt: at(2, 1) }),
        memory('baz', { project: { id: 1, name: 'qux' } }),
      ],
      { now, view: 'every', whole: false }
    )
  ).toEqual({
    groups: [
      ['Today', ['foo'], undefined],
      ['March', ['bar'], undefined],
    ],
    rest: [],
  });
});

test('only the latest projects are previewed when there are many', () => {
  const memories = ['a', 'b', 'c', 'd', 'e', 'f'].map((name, id) =>
    memory(name, { project: { id, name } })
  );

  expect([
    shape(memories, { view: 'all', whole: false }),
    shape(memories, { view: 'all', whole: true }),
  ]).toEqual([
    { groups: rows('a', 'b', 'c', 'd'), rest: ['e', 'f'] },
    { groups: rows('a', 'b', 'c', 'd', 'e', 'f'), rest: [] },
  ]);
});

test('a search looks past the text and says what matched', () => {
  const memories = [
    memory('foo', {
      chat: { id: 1, title: 'Bar' },
      details: 'One. Two baz. Three.',
      project: { id: 1, name: 'Qux' },
    }),
  ];

  function check(query: string, found: boolean, note?: string) {
    expect([
      searchMemories(memories, query).length > 0,
      memories.map((each) => matchNote(each, query)),
    ]).toEqual([found, [note]]);
  }

  check('', true);
  check('QUX foo', true);
  check('foo baz', true, 'Two baz.');
  check('bar', true, 'From Bar');
});
