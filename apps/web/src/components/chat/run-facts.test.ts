import type { ToolResult } from '@/lib/chat/transcript';
import { expect, test } from 'vitest';

import { currentCall, facts } from './run-facts';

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
