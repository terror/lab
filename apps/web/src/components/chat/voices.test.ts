import type { Row } from '@/lib/chat/rows';
import type { SpeakerOf } from '@/lib/chat/speakers';
import type { Sender } from '@lab/protocol/messages';
import { expect, test } from 'vitest';

import { voicesOf } from './voices';

const speakerOf: SpeakerOf = (sender) =>
  sender.kind === 'person'
    ? { id: sender.id, image: null, name: sender.name }
    : undefined;

function person(name: string, asked: boolean): Sender {
  return { asked, id: name, kind: 'person', name };
}

function said(sent: number, sender: Sender): Row {
  return {
    bubble: { files: [], id: 'bar', images: [], sender, text: 'bar' },
    entryId: sent,
    key: `${sent}`,
    kind: 'user',
    sent,
  };
}

function answer(key: string): Row {
  return { key, kind: 'assistant', parts: [], state: 'streaming' };
}

test('messages close together group by who wrote them, and answers name who asked', () => {
  const rows = [
    said(0, person('foo', true)),
    said(299_999, person('foo', false)),
    said(599_999, person('foo', false)),
    said(600_000, person('baz', false)),
    answer('baz'),
    answer('qux'),
    said(600_001, { kind: 'owner' }),
    answer('bob'),
    said(600_002, { kind: 'schedule', run: 1, task: 1 }),
    answer('bill'),
  ];

  const voices = voicesOf(rows, speakerOf);

  expect(rows.map((row) => voices.get(row))).toEqual([
    { place: 'first' },
    { place: 'next' },
    { place: 'first' },
    { place: 'first' },
    { asker: { id: 'foo', image: null, name: 'foo' } },
    undefined,
    { place: 'first' },
    { asker: 'me' },
    { place: 'first' },
    { asker: undefined },
  ]);
});
