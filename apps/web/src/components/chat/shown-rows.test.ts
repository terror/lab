import type { Part } from '@/lib/chat/parts';
import type { SavedRow, Span } from '@/lib/chat/rows';
import type { ToolResult } from '@/lib/chat/tool-results';
import type { Sender } from '@lab/protocol/messages';
import { expect, test } from 'vitest';

import { foldChecks, keyRows, mergeReplies, streamRows } from './shown-rows';

const model = { id: 'foo', provider: 'bar' };

const span: Span = { end: 1, start: 0 };

function reply(key: string, text: string, took = span): SavedRow {
  return {
    entryId: 1,
    key,
    kind: 'assistant',
    model,
    parts: [{ text, type: 'text' }],
    rounds: [{ at: 0, parts: 1, span: took }],
    span: took,
    state: 'saved',
  };
}

function user(key: string): SavedRow {
  return {
    bubble: {
      files: [],
      id: key,
      images: [],
      sender: { kind: 'owner' },
      text: 'foo',
    },
    entryId: 1,
    key,
    kind: 'user',
  };
}

function keyed(row: SavedRow) {
  return { key: row.key, row };
}

function streamed(key: string, parts: Part[]) {
  return { key, row: { key, kind: 'assistant', parts, state: 'streaming' } };
}

test('consecutive replies merge into one row per turn', () => {
  expect(
    mergeReplies([
      user('a'),
      reply('b', 'foo'),
      reply('c', 'bar'),
      user('d'),
      reply('e', 'baz'),
    ])
  ).toEqual([
    user('a'),
    {
      ...reply('b', 'foo'),
      parts: [
        { text: 'foo', type: 'text' },
        { text: 'bar', type: 'text' },
      ],
      rounds: [
        { at: 0, parts: 1, span },
        { at: 1, parts: 1, span },
      ],
    },
    user('d'),
    reply('e', 'baz'),
  ]);
});

function asked(key: string, entryId: number, sender: Sender): SavedRow {
  return {
    bubble: { files: [], id: key, images: [], sender, text: 'foo' },
    entryId,
    key,
    kind: 'user',
    sent: entryId,
  };
}

function checked(id: string): SavedRow {
  return {
    entryId: 1,
    key: id,
    kind: 'assistant',
    model,
    parts: [
      { arguments: {}, id, name: 'schedule_unchanged', type: 'toolCall' },
    ],
    rounds: [],
    span,
    state: 'saved',
  };
}

test('scheduled checks that found nothing fold into one line', () => {
  const schedule: Sender = { kind: 'schedule', run: 1, task: 9 };

  const rows = [
    asked('a', 1, schedule),
    checked('b'),
    asked('c', 2, schedule),
    checked('d'),
    asked('e', 3, schedule),
    checked('refused'),
    asked('f', 4, { kind: 'owner' }),
    checked('g'),
  ];

  const done = { output: '', status: 'done' as const };

  const results = new Map<string, ToolResult>([
    ['b', done],
    ['d', done],
    ['g', done],
    ['refused', { output: '', status: 'failed' }],
  ]);

  expect(foldChecks(rows, results)).toEqual([
    {
      count: 2,
      entryId: 1,
      key: 'checks-1',
      kind: 'checks',
      last: 2,
      task: 9,
    },
    ...rows.slice(4),
  ]);
});

test('merged replies span the whole turn', () => {
  expect(
    mergeReplies([
      reply('a', 'foo', { end: 3, start: 1 }),
      reply('b', 'bar', { end: 9, start: 5 }),
    ])
  ).toEqual([
    {
      ...reply('a', 'foo'),
      parts: [
        { text: 'foo', type: 'text' },
        { text: 'bar', type: 'text' },
      ],
      rounds: [
        { at: 0, parts: 1, span: { end: 3, start: 1 } },
        { at: 1, parts: 1, span: { end: 9, start: 5 } },
      ],
      span: { end: 9, start: 1 },
    },
  ]);
});

test('a streaming reply joins the last reply or starts the next one', () => {
  const foo: Part = { text: 'foo', type: 'text' };

  const bar: Part = { text: 'bar', type: 'text' };

  expect(streamRows(keyRows([user('a'), reply('b', 'foo')]), [])).toEqual([
    keyed(user('a')),
    { key: 'reply-a-1', row: reply('b', 'foo') },
  ]);

  expect(
    streamRows(keyRows([user('a'), reply('b', 'foo', { end: 2, start: 1 })]), [
      bar,
    ])
  ).toEqual([
    keyed(user('a')),
    {
      key: 'reply-a-1',
      row: {
        key: 'reply-a-1',
        kind: 'assistant',
        parts: [foo, bar],
        rounds: [{ at: 0, parts: 1, span: { end: 2, start: 1 } }],
        span: { end: 2, start: 1 },
        state: 'streaming',
      },
    },
  ]);

  expect(
    streamRows(keyRows([user('a'), reply('b', 'foo'), user('c')]), [bar])
  ).toEqual([
    keyed(user('a')),
    { key: 'reply-a-1', row: reply('b', 'foo') },
    keyed(user('c')),
    streamed('reply-c-1', [bar]),
  ]);

  expect(streamRows(keyRows([]), [bar])).toEqual([
    streamed('reply-start-1', [bar]),
  ]);
});

test('a run that has written nothing yet still has a reply row to hold its line', () => {
  expect([
    streamRows(keyRows([user('a')]), [], true),
    streamRows(keyRows([user('a'), reply('b', 'foo')]), [], true),
    streamRows(keyRows([user('a')]), [], false),
  ]).toEqual([
    [keyed(user('a')), streamed('reply-a-1', [])],
    [keyed(user('a')), { key: 'reply-a-1', row: reply('b', 'foo') }],
    [keyed(user('a'))],
  ]);
});
