import type { LiveState } from '@earendil-works/pi-durable';
import { expect, test } from 'vitest';

import { liveRun, runPhase } from './run-phase';

test('a run is in one phase at a time', () => {
  const run = { run: {} } as unknown as LiveState;

  expect([
    runPhase(undefined, false),
    runPhase(run, false),
    runPhase(run, true),
    runPhase({ ...run, tools: [{ status: 'running' }] } as LiveState, false),
    runPhase({ ...run, run: { afterRun: {} } } as unknown as LiveState, false),
    runPhase(
      { ...run, generation: { retry: { at: 0, error: 'foo' } } } as LiveState,
      true
    ),
  ]).toEqual([
    { kind: 'idle' },
    { kind: 'thinking' },
    { kind: 'answering' },
    { kind: 'tools' },
    { kind: 'finishing' },
    { kind: 'retrying', retry: { at: 0, error: 'foo' } },
  ]);
});

test('a run is live until it is finishing, and only a thinking one has an activity', () => {
  const clock = { at: 0, linked: true, start: 0, waited: 0 };

  const retry = { at: 0, error: 'foo', from: 0 };

  expect([
    liveRun(undefined, { kind: 'thinking' }, 'bar'),
    liveRun(clock, { kind: 'finishing' }, 'bar'),
    liveRun(clock, { kind: 'tools' }, 'bar'),
    liveRun(clock, { kind: 'retrying', retry }, 'bar'),
    liveRun(clock, { kind: 'thinking' }, 'bar'),
  ]).toEqual([
    undefined,
    undefined,
    { clock, step: { kind: 'busy' } },
    { clock, step: { backoff: retry, kind: 'retrying' } },
    { clock, step: { activity: 'bar', kind: 'thinking' } },
  ]);
});
