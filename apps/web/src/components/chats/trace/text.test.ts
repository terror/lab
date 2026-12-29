import { type TraceTurn, everyAction, traceTurns } from '@/lib/chat/trace';
import { agent, message, model, step, tool } from '@/test/trace';
import { CONTINUE_PROMPT } from '@lab/protocol/schemas';
import { expect, test } from 'vitest';

import {
  actionNote,
  actionTitle,
  actionWhen,
  searchTrace,
  stepText,
  took,
  traceText,
} from './text';

const turns = traceTurns([
  message(1),
  step(2, { kind: 'system' }),
  model(3, ['bar'], { thinking: 'thought' }),
  tool(6, 'bar', { text: 'result' }),
  message(4, agent),
  model(5, [], { error: 'broken' }, { agent, failed: true }),
  step(7, { kind: 'system' }),
  model(8, [], { text: 'reply' }),
  message(9),
  model(10, ['qux']),
  tool(11, 'qux', { failed: true, text: 'broken' }),
  step(12, { kind: 'marker' }, { title: 'Compaction' }),
  model(13, ['bob']),
  step(14, { kind: 'message' }, { text: CONTINUE_PROMPT }),
]);

function actionsOf(all: readonly TraceTurn[]) {
  return all.flatMap((turn) => everyAction(turn.actions));
}

function when(key: string) {
  const action = actionsOf(turns).find((candidate) => candidate.key === key);

  return action && actionWhen(action);
}

function copied(key: string) {
  const action = actionsOf(turns).find((candidate) => candidate.key === key);

  return action && stepText(turns, action);
}

test('steps are named for what they did', () => {
  expect(
    actionsOf(turns).map((action) => [actionTitle(action), actionNote(action)])
  ).toEqual([
    ['System prompt', '3 characters'],
    ['Ran foo', 'thought'],
    ['Got its task', 'foo'],
    ['No reply', 'broken'],
    ['System prompt changed', '3 characters'],
    ['Replied', 'reply'],
    ['Couldn’t run foo', 'broken'],
    ['Compaction', 'foo'],
    ['Running foo', ''],
    ['Asked to finish answering', CONTINUE_PROMPT],
  ]);
});

test('a copied step carries what led to it', () => {
  expect([copied('5'), copied('10:qux')]).toEqual([
    [
      'Request: foo',
      'Subagent: baz\nTask: foo',
      `## Got its task (${when('4')})`,
      'foo',
      `## No reply (${when('5')})`,
      'Error: broken',
    ].join('\n\n'),
    [
      'Lab said before: reply',
      'Request: foo',
      `## Couldn’t run foo (${when('10:qux')})`,
      'foo {}',
      'Error: broken',
    ].join('\n\n'),
  ]);
});

test('a copied trace is split by request and subagent', () => {
  expect(traceText(1, turns.slice(0, 1))).toBe(
    [
      'Trace of chat 1',
      '# foo',
      `## System prompt (${when('2')})`,
      'foo',
      `## Ran foo (${when('3:bar')})`,
      'Thought: thought',
      'foo {}',
      'Result: result',
      '# Subagent: baz',
      `## Got its task (${when('4')})`,
      'foo',
      `## No reply (${when('5')})`,
      'Error: broken',
      '# Back to Lab',
      `## System prompt changed (${when('7')})`,
      'foo',
      `## Replied (${when('8')})`,
      'reply',
    ].join('\n\n')
  );
});

test('searching keeps the way down to each match', () => {
  expect([
    searchTrace(turns, ' '),
    searchTrace(turns, 'Subagent'),
    searchTrace(turns, 'BAZ'),
    searchTrace(turns, 'compaction'),
  ]).toEqual([
    undefined,
    new Set(),
    new Set(['turn:1', '3:bar', 'agent:9', '4', '5']),
    new Set(['turn:9', '12']),
  ]);
});

test('time is shown in the unit that suits it', () => {
  expect([took(2), took(1_440), took(151_000)]).toEqual([
    '2ms',
    '1.4s',
    '2m 31s',
  ]);
});
