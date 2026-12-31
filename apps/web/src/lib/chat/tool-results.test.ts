import type { TranscriptItem } from '@earendil-works/pi-durable';
import { expect, test } from 'vitest';

import { toolHistory, toolResults } from './tool-results';

function entry(message: object, data?: object) {
  return {
    entry: { data, model: [message] },
    kind: 'entry',
  } as unknown as TranscriptItem;
}

function toolResult(toolCallId: string, isError: boolean, data?: object) {
  return entry(
    {
      content: [{ text: 'foo', type: 'text' }],
      isError,
      role: 'toolResult',
      timestamp: 9,
      toolCallId,
      toolName: 'bar',
    },
    data
  );
}

test('tool results carry when they ran and whether they were stopped', () => {
  expect(
    Object.fromEntries(
      toolResults([
        entry({
          content: [{ arguments: {}, id: 'a', name: 'bar', type: 'toolCall' }],
          durationMs: 2,
          role: 'assistant',
          timestamp: 1,
        }),
        toolResult('a', false),
        toolResult('b', true),
        toolResult('c', true, {
          diagnostics: [{ code: 'aborted', message: 'baz', severity: 'error' }],
        }),
      ])
    )
  ).toEqual({
    a: { output: 'foo', span: { end: 9, start: 3 }, status: 'done' },
    b: { output: 'foo', status: 'failed' },
    c: { output: 'foo', status: 'stopped' },
  });
});

test('tool history lists every call with its result details', () => {
  expect(
    toolHistory(
      [
        {
          bubble: {
            files: [],
            id: 'a',
            images: [],
            sender: { kind: 'owner' },
            text: 'foo',
          },
          entryId: 1,
          key: 'a',
          kind: 'user',
        },
        {
          key: 'b',
          kind: 'assistant',
          parts: [
            { text: 'foo', type: 'text' },
            { arguments: { bar: 1 }, id: 'c', name: 'baz', type: 'toolCall' },
            { arguments: {}, id: 'd', name: 'qux', type: 'toolCall' },
          ],
          state: 'streaming',
        },
      ],
      new Map([['c', { details: 'quux', output: '', status: 'done' }]])
    )
  ).toEqual([
    { args: { bar: 1 }, details: 'quux', name: 'baz' },
    { args: {}, details: undefined, name: 'qux' },
  ]);
});
