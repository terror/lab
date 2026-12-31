import { expect, test } from 'bun:test';

import { parseMessage, senderOf } from './messages';

const author = { id: 'foo', name: 'bar' };

test('every stored message says who sent it', () => {
  expect(
    [
      {},
      { agent: 'foo' },
      { author },
      { asked: false, author },
      { scheduled: { run: 1, task: 2 } },
      { scheduled: 'foo' },
    ].map((data) => senderOf(parseMessage(data) ?? {}))
  ).toEqual([
    { kind: 'owner' },
    { kind: 'agent', name: 'foo' },
    { asked: true, id: 'foo', kind: 'person', name: 'bar' },
    { asked: false, id: 'foo', kind: 'person', name: 'bar' },
    { kind: 'schedule', run: 1, task: 2 },
    { kind: 'owner' },
  ]);
});

test('a message keeps its text when what it points at or its schedule cannot be read', () => {
  expect(
    parseMessage({ pointers: [{ name: 'foo' }], scheduled: {}, text: 'bar' })
  ).toEqual({ files: [], text: 'bar' });
});
