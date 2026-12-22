import type { ToolResult } from '@/components/tools';
import { expect, test } from 'vitest';

import { facts } from './run-facts';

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
