import type { RunEnding } from '@lab/protocol/schemas';
import { expect, test } from 'vitest';
import { renderHook } from 'vitest-browser-react';

import { runEnding, useSlip } from './run-failure';

test('a run that ends early says what it keeps', () => {
  expect([
    runEnding('aborted', { steps: 5, wrote: true }),
    runEnding('aborted', { steps: 1, wrote: false }),
    runEnding('aborted', { steps: 0, wrote: true }),
    runEnding('model_error', { steps: 2, wrote: false }),
    runEnding('model_error', { steps: 0, wrote: false }),
  ]).toEqual([
    {
      kept: '5 finished steps and the partial answer are kept',
      title: 'Stopped',
    },
    { kept: '1 finished step is kept', title: 'Stopped' },
    { kept: 'the partial answer is kept', title: 'Stopped' },
    {
      kept: '2 finished steps are kept',
      title: 'Couldn’t get an answer from the model',
    },
    { kept: undefined, title: 'Couldn’t get an answer from the model' },
  ]);
});

async function finish(failure?: RunEnding) {
  const { rerender, result } = await renderHook(
    (running = true) => useSlip(running, failure),
    { initialProps: true }
  );

  await rerender(false);

  return result.current;
}

test('only the first failure in a row slips', async () => {
  expect([
    await finish('model_error'),
    await finish('model_error'),
    await finish('aborted'),
    await finish('model_error'),
    await finish(),
    await finish('model_error'),
  ]).toEqual([true, false, false, false, false, true]);
});
