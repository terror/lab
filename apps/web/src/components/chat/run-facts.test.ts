import type { ToolResult } from '@/lib/chat/tool-results';
import { expect, test } from 'vitest';

import { currentCall, facts, updatesApp, workOf } from './run-facts';

test('a receipt counts apps apart from files', () => {
  const calls = ['artifact_create', 'image_generate'].map((name) => ({
    arguments: {},
    id: name,
    name,
    type: 'toolCall' as const,
  }));

  const results = new Map<string, ToolResult>(
    calls.map(({ id }) => [id, { output: '', status: 'done' }])
  );

  expect(facts(calls, results)).toEqual([
    { count: 1, label: '1 app', rank: 2, target: 'artifact_create' },
    { count: 1, label: '1 file', rank: 2, target: 'image_generate' },
  ]);
});

test('a call that waits on you comes before one still running', () => {
  const calls = ['ask_user', 'web_fetch'].map((name) => ({
    arguments: {},
    id: name,
    name,
    type: 'toolCall' as const,
  }));

  expect(currentCall(calls, new Map(), new Map())?.id).toBe('ask_user');
});

test('an app is being updated until its call has a result', () => {
  const call = {
    arguments: { id: 'foo' },
    id: 'bar',
    name: 'artifact_update',
    type: 'toolCall' as const,
  };

  const steps = [{ call, kind: 'tool' as const }];

  const results = new Map<string, ToolResult>([
    ['bar', { output: '', status: 'done' }],
  ]);

  expect([
    updatesApp('foo', steps, new Map()),
    updatesApp('baz', steps, new Map()),
    updatesApp('foo', steps, results),
  ]).toEqual([true, false, false]);
});

test('the mark shows what Lab’s own tools do and thinking for the rest', () => {
  const calls = ['foo', 'forget', 'web_search'].map((name) => ({
    arguments: {},
    id: name,
    name,
    type: 'toolCall' as const,
  }));

  expect([undefined, ...calls].map(workOf)).toEqual([
    'thinking',
    'thinking',
    'thinking',
    'searching',
  ]);
});
