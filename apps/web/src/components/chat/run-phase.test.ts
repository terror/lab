import type { LiveState } from '@earendil-works/pi-durable';
import { expect, test } from 'vitest';

import { liveRun } from './run-phase';

const clock = { at: 0, linked: true, start: 0, waited: 0 };

const backoff = { at: 0, error: 'foo' };

const retrying = { generation: { retry: backoff } };

const tools = [{ status: 'running' }];

const busy = { kind: 'busy' };

test.each([
  ['nothing runs', { run: undefined }, false, undefined],
  ['it thinks', {}, false, { activity: 'bar', kind: 'thinking' }],
  ['it answers', {}, true, busy],
  ['a tool runs', { tools }, false, busy],
  ['it finishes', { run: { afterRun: {} } }, false, undefined],
  ['it retries', { ...retrying, tools }, true, { backoff, kind: 'retrying' }],
])('while %s, a run shows its one step', (_, live, answering, step) => {
  const state = { run: {}, ...live } as unknown as LiveState;

  expect([
    liveRun(clock, state, answering, 'bar'),
    liveRun(undefined, state, answering, 'bar'),
  ]).toEqual([step && { clock, step }, undefined]);
});
