import { expect, test } from 'vitest';

import type { Part } from './parts';
import type { Row, Span } from './rows';
import type { ToolResult } from './tool-results';
import { foldChecks, keyRows, mergeReplies, streamRows } from './transcript';

function reply(key: string, text: string, span?: Span): Row {
  return {
    key,
    kind: 'assistant',
    parts: [{ text, type: 'text' }],
    span,
  };
}

function user(key: string): Row {
  return {
    bubble: { id: key, text: 'foo' },
    entryId: 1,
    key,
    kind: 'user',
  };
}

function keyed(row: Row) {
  return { key: row.key, row };
}

function streamed(key: string, parts: Part[]) {
  return { key, row: { key, kind: 'assistant', parts, streaming: true } };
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
      key: 'b',
      kind: 'assistant',
      parts: [
        { text: 'foo', type: 'text' },
        { text: 'bar', type: 'text' },
      ],
    },
    user('d'),
    reply('e', 'baz'),
  ]);
});

function asked(key: string, entryId: number, task?: number): Row {
  return {
    bubble: { id: key, text: 'foo' },
    entryId,
    key,
    kind: 'user',
    sent: entryId,
    task,
  };
}

function checked(id: string): Row {
  return {
    key: id,
    kind: 'assistant',
    parts: [
      { arguments: {}, id, name: 'schedule_unchanged', type: 'toolCall' },
    ],
  };
}

test('scheduled checks that found nothing fold into one line', () => {
  const rows = [
    asked('a', 1, 9),
    checked('b'),
    asked('c', 2, 9),
    checked('d'),
    asked('e', 3, 9),
    checked('refused'),
    asked('f', 4),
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
      key: 'a',
      kind: 'assistant',
      parts: [
        { text: 'foo', type: 'text' },
        { text: 'bar', type: 'text' },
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
        span: { end: 2, start: 1 },
        streaming: true,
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
