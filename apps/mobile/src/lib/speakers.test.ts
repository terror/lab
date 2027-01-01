import type { Sender } from '@lab/protocol/messages';
import { expect, test } from 'bun:test';

import { speakerOf } from './speakers';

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
