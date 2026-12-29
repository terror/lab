import type { TraceStep } from '@/lib/data/trace';
import { agent, message, model, step, tool } from '@/test/trace';
import { CONTINUE_PROMPT } from '@lab/protocol/schemas';
import { expect, test } from 'vitest';

import {
  type ModelStep,
  contextOf,
  errorOf,
  everyAction,
  failureGroups,
  foldRuns,
  openingAction,
  pathTo,
  runTurns,
  segmentsOf,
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

const actions = turns.flatMap((turn) => everyAction(turn.actions));

test('steps are grouped into turns, calls and subagents', () => {
  expect(
    actions.map(({ failed, key, leads, stopped }) => ({
      failed,
      key,
      leads,
      path: pathTo(turns, key),
      stopped,
    }))
  ).toEqual([
    {
      failed: true,
      key: '2:foo',
      leads: true,
      path: ['turn:1'],
      stopped: false,
    },
    {
      failed: false,
      key: '2:bar',
      leads: false,
      path: ['turn:1'],
      stopped: false,
    },
    {
      failed: false,
      key: '4',
      leads: true,
      path: ['turn:1', 'agent:9'],
      stopped: false,
    },
    {
      failed: true,
      key: '5',
      leads: true,
      path: ['turn:1', 'agent:9'],
      stopped: true,
    },
    { failed: false, key: '7', leads: true, path: ['turn:1'], stopped: false },
    {
      failed: true,
      key: '9:qux',
      leads: true,
      path: ['turn:8'],
      stopped: false,
    },
    { failed: false, key: '11', leads: true, path: ['turn:8'], stopped: false },
  ]);

  expect(pathTo(turns, 'foo')).toEqual([]);
});

test('a trace opens on what stopped it, and repeated errors are merged', () => {
  expect({
    groups: failureGroups(turns).map((group) => group.map(errorOf)),
    opening: openingAction(turns)?.key,
    plain: openingAction(traceTurns([message(1), model(2)]))?.key,
  }).toEqual({
    groups: [['Failed https://foo', 'Failed https://bar'], ['qux']],
    opening: '5',
    plain: '2',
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

test('time is split between the model and its tools', () => {
  const [first] = actions;

  expect({
    segments: first && segmentsOf(first),
    span: turns[0] && spanOf(turns[0].actions, turns[0].start),
  }).toEqual({
    segments: [
      { end: 2_500, kind: 'model', start: 2_000 },
      { end: 3_000, kind: 'tool', start: 2_900 },
    ],
    span: { end: 7_500, start: 1_000 },
  });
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

test('four of the same call made together fold into one', () => {
  const calls = ['foo', 'bar', 'baz', 'qux'];

  const folded = traceTurns([
    message(1),
    model(2, calls),
    ...calls.map((call, index) => tool(index + 3, call)),
    model(7, ['bob']),
    tool(8, 'bob'),
  ]);

  expect({
    path: pathTo(folded, '2:bar'),
    runs: folded
      .flatMap((turn) => foldRuns(turn.actions))
      .map((run) => run.length),
  }).toEqual({ path: ['turn:1', 'run:2:foo'], runs: [4, 1] });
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
