import type { ToolResult } from '@/lib/chat/tool-results';
import { expect, test } from 'vitest';

import { currentCall, updatesApp, workOf } from './run-facts';

test('a call that waits on you comes before one still running', () => {
  const calls = ['ask_user', 'web_fetch'].map((name) => ({
    arguments: {},
    id: name,
    name,
    type: 'toolCall' as const,
  }));

  expect(currentCall(calls, new Map(), new Map())?.id).toBe('ask_user');
});

test('a script that waits for approval comes before a call still running', () => {
  const calls = ['codemode', 'web_fetch'].map((name) => ({
    arguments: {},
    id: name,
    name,
    type: 'toolCall' as const,
  }));

  const progress = new Map([
    [
      'codemode',
      {
        details: {
          approvals: [{ action: 'foo', callId: 'codemode/c1', summary: [] }],
        },
        status: 'waiting' as const,
      },
    ],
  ]);

  expect(currentCall(calls, progress, new Map())?.id).toBe('codemode');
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
