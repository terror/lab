import { renderHookWithQuery, stubFetch } from '@/test/helpers';
import type { Sender } from '@lab/protocol/messages';
import { expect, test } from 'vitest';

import { senderSpeaker, speakersIn, useChosen, useSpeakers } from './speakers';

const foo = { id: 'foo', image: 'qux', name: 'foo' };
const bar = { id: 'bar', image: null, name: 'bar' };
const baz = { id: 'baz', image: null, name: 'baz' };

function person({ id, name }: { id: string; name: string }): Sender {
  return { asked: true, id, kind: 'person', name };
}

function named(name: string) {
  return { id: name, image: null, name };
}

test('messages from others name who wrote them, and older ones came from the owner', async () => {
  stubFetch(({ pathname }) =>
    Response.json(
      pathname === '/api/auth/get-session'
        ? { session: { id: 'foo' }, user: bar }
        : { owned: false, shared: { owner: foo, people: [bar] } }
    )
  );

  const { result } = await renderHookWithQuery(() => useSpeakers(1));

  await expect
    .poll(() =>
      [{ kind: 'owner' } as const, ...[foo, bar, baz].map(person)].map(
        (sender) => result.current(sender)
      )
    )
    .toEqual([
      expect.objectContaining(foo),
      expect.objectContaining(foo),
      undefined,
      baz,
    ]);
});

test('messages from a coding agent name it', () => {
  expect(
    [{ kind: 'agent', name: 'foo' } as const, person(bar)].map((sender) =>
      senderSpeaker(sender, () => bar)
    )
  ).toEqual([{ id: 'agent', image: null, name: 'foo' }, bar]);
});

test('people go by first name unless someone else here has it too', () => {
  expect(
    speakersIn({
      owner: named('foo bar'),
      people: [named('baz bar'), named('foo qux')],
    }).map(({ label, tone }) => [label, tone?.ink])
  ).toEqual([
    ['foo bar', 'text-person-1'],
    ['baz', 'text-person-2'],
    ['foo qux', 'text-person-3'],
  ]);
});

test('people chosen for a new shared chat go by the names they will have in it', async () => {
  const people = ['bar baz', 'qux'].map(named);

  stubFetch(({ pathname }) =>
    Response.json(
      pathname === '/api/auth/get-session'
        ? { session: { id: 'foo' }, user: bar }
        : { people }
    )
  );

  const { result } = await renderHookWithQuery(() => useChosen(['bar baz']));

  await expect
    .poll(() => result.current.map(({ label, tone }) => [label, tone?.ink]))
    .toEqual([['bar baz', 'text-person-2']]);
});
