import type { Sender } from '@lab/protocol/messages';
import { expect, test } from 'bun:test';

import { askedByMe, speakerOf } from './speakers';

const message = (id: string, asked: boolean, queued = false) => ({
  files: [],
  images: [],
  key: id,
  kind: 'message' as const,
  queued,
  sender: { asked, id, kind: 'person' as const, name: id },
  text: id,
});

test('your own messages have no name, in your chats and in others', () => {
  const senders: Sender[] = [
    { kind: 'owner' },
    { asked: true, id: 'foo', kind: 'person', name: 'Foo' },
    { asked: true, id: 'bar', kind: 'person', name: 'Bar' },
    { kind: 'agent', name: 'Baz' },
    { kind: 'schedule', run: 1, task: 1 },
  ];

  const speakers = (owner?: { name: string }) =>
    senders.map((sender) => speakerOf(sender, { me: 'foo', owner }));

  expect(speakers()).toEqual([
    { mine: true, name: undefined },
    { mine: true, name: undefined },
    { mine: false, name: 'Bar' },
    { mine: false, name: 'Baz' },
    { mine: true, name: 'Scheduled task' },
  ]);

  expect(speakers({ name: 'Bar' })).toEqual([
    { mine: false, name: 'Bar' },
    { mine: true, name: undefined },
    { mine: false, name: 'Bar' },
    { mine: false, name: 'Baz' },
    { mine: false, name: 'Scheduled task' },
  ]);
});

test('only the person who asked last can try again', () => {
  const reader = { me: 'foo', owner: undefined };

  expect([
    askedByMe([message('foo', true), message('bar', false)], reader),
    askedByMe([message('foo', true), message('bar', true, true)], reader),
    askedByMe([message('foo', true), message('bar', true)], reader),
    askedByMe([], reader),
    askedByMe([], { ...reader, owner: { name: 'bar' } }),
  ]).toEqual([true, true, false, true, false]);
});
