import type { TraceStep } from '@/lib/data/trace';
import { agent, message, model, step, tool } from '@/test/trace';
import { CONTINUE_PROMPT } from '@lab/protocol/schemas';
import { expect, test } from 'vitest';

import {
  type ModelStep,
  contextOf,
  everyAction,
  outcomeOf,
  placeOf,
  runTurns,
  spanOf,
  traceTurns,
} from './trace';

const steps = [
  message(1),
  model(2, ['foo', 'bar']),
  tool(3, 'foo', { failed: true, text: 'Failed https://foo' }),
  tool(6, 'bar'),
  message(4, agent),
  model(5, [], { error: 'qux' }, { agent, failed: true }),
  model(7),
  message(8),
  model(9, ['qux']),
  tool(10, 'qux', { failed: true, text: 'Failed https://bar' }),
  model(11),
];

const turns = traceTurns(steps);

test('steps are grouped into turns, calls and subagents', () => {
  expect({
    actions: turns.map((turn) =>
      everyAction(turn.actions).map(({ failed, key, leads }) => ({
        failed,
        key,
        leads,
      }))
    ),
    place: placeOf(turns, '5')?.agents.map(({ key }) => key),
    span: turns[0] && spanOf(turns[0].actions, turns[0].start),
  }).toEqual({
    actions: [
      [
        { failed: true, key: '2:foo', leads: true },
        { failed: false, key: '2:bar', leads: false },
        { failed: false, key: '4', leads: true },
        { failed: true, key: '5', leads: true },
        { failed: false, key: '7', leads: true },
      ],
      [
        { failed: true, key: '9:qux', leads: true },
        { failed: false, key: '11', leads: true },
      ],
    ],
    place: ['agent:9'],
    span: { end: 7_500, start: 1_000 },
  });
});

test('a run is the turn its reply is in, nudges included', () => {
  const all = traceTurns([
    message(1),
    model(2),
    message(3),
    model(4),
    step(5, { kind: 'message' }, { text: CONTINUE_PROMPT }),
    model(6),
  ]);

  expect(
    [2, 6, 7].map((id) => runTurns(all, id).map(({ key }) => key))
  ).toEqual([['turn:1'], ['turn:3'], []]);
});

test('a call that loses most of the cache is a miss', () => {
  const [turn] = traceTurns([
    message(1),
    model(2, [], { cacheWrite: 10 }),
    model(3, [], { cacheRead: 10 }),
    model(4, [], { cacheRead: 4, cacheWrite: 6 }),
    model(5, [], {}, { failed: true }),
    model(6, [], { cacheRead: 10 }),
  ]);

  expect(turn?.actions.map(({ missed }) => missed)).toEqual([
    false,
    false,
    true,
    false,
    false,
  ]);
});

test('context leaves out what the model could no longer see', () => {
  const last = model(7) as ModelStep;

  const { earlier, fresh, next, previous } = contextOf(
    [
      message(1),
      step(2, { kind: 'marker' }, { head: 3 as TraceStep['head'] }),
      message(3),
      message(4, agent),
      model(5),
      step(6, { kind: 'marker' }, { omits: [3] as TraceStep['omits'] }),
      last,
      model(8),
    ],
    last
  );

  expect({
    earlier: earlier.map(({ id }) => id),
    fresh: fresh.map(({ id }) => id),
    next: next?.id,
    previous: previous?.id,
  }).toEqual({ earlier: [5], fresh: [6], next: 8, previous: 5 });
});

test('a call that was declined or cut short is not a failure', () => {
  const details = {
    declined: { approval: { action: 'foo', decision: 'denied', summary: [] } },
    stopped: { error: { issues: [], kind: 'aborted', message: 'foo' } },
  };

  const calls = [
    step(3, {
      callId: 'foo',
      details: details.declined,
      durationMs: 1,
      kind: 'tool',
    }),
    step(
      4,
      { callId: 'bar', details: details.stopped, durationMs: 1, kind: 'tool' },
      { failed: true }
    ),
    tool(5, 'baz', { failed: true }),
    tool(6, 'qux'),
  ];

  const [turn] = traceTurns([
    message(1),
    model(2, ['foo', 'bar', 'baz', 'qux', 'bob']),
    ...calls,
  ]);

  expect(turn?.actions.map(outcomeOf)).toEqual([
    'declined',
    'stopped',
    'failed',
    'done',
    'stopped',
  ]);
});
