import type { Row } from '@/lib/chat/rows';
import type { SpeakerOf } from '@/lib/chat/speakers';
import { expect, test } from 'vitest';

import { voicesOf } from './voices';

const foo = { id: 'foo', image: null, name: 'foo' };

const speakerOf: SpeakerOf = (author) => author;

function said(
  sent: number,
  bubble: { asked?: boolean; author?: typeof foo },
  task?: number
): Row {
  return {
    bubble: { files: [], id: 'bar', images: [], text: 'bar', ...bubble },
    entryId: sent,
    key: `${sent}`,
    kind: 'user',
    sent,
    task,
  };
}

function answer(key: string): Row {
  return { key, kind: 'assistant', parts: [], state: 'streaming' };
}

test('messages close together group by who wrote them, and answers name who asked', () => {
  const rows = [
    said(0, { asked: true, author: foo }),
    said(299_999, { asked: false, author: foo }),
    said(599_999, { asked: false, author: foo }),
    said(600_000, { asked: false }),
    answer('baz'),
    answer('qux'),
    said(600_001, { asked: true }),
    answer('bob'),
    said(600_002, {}, 1),
    answer('bill'),
  ];

  const voices = voicesOf(rows, speakerOf);

  expect(rows.map((row) => voices.get(row))).toEqual([
    { place: 'first' },
    { place: 'next' },
    { place: 'first' },
    { place: 'first' },
    { asker: foo },
    undefined,
    { place: 'first' },
    { asker: 'me' },
    { place: 'first' },
    { asker: undefined },
  ]);
});
