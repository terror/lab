import { expect, test } from 'bun:test';

import { DeadlineSandbox, workerSlots } from './codemode';

test('scripts stop at the default deadline, and never after the longest one', async () => {
  const sandbox = new DeadlineSandbox({ maxTimeoutMs: 200, timeoutMs: 100 });

  async function timeout(requested: number | undefined, actual: number) {
    const { result } = sandbox.start('while (true) {}', {
      onCall: () => undefined,
      seed: 0,
      startedAt: 0,
      timeoutMs: requested,
    });

    expect(await result).toEqual({
      calls: [],
      error: {
        kind: 'timeout',
        message: `Execution timed out after ${actual} ms`,
      },
      ok: false,
      output: [],
    });
  }

  await timeout(undefined, 100);
  await timeout(150, 150);
  await timeout(60_000, 200);

  await sandbox.close();
});

test('scripts past the limit are refused until a running one exits', async () => {
  const exits = new Array<Promise<void>>();

  const sandbox = new DeadlineSandbox({
    acquireWorker: workerSlots(1),
    maxTimeoutMs: 200,
    onWorkerStarted: (exited) => {
      exits.push(exited);
    },
    timeoutMs: 200,
  });

  const start = (code: string) =>
    sandbox.start(code, { onCall: () => undefined, seed: 0, startedAt: 0 })
      .result;

  const running = start('while (true) {}');

  expect(await start('return "foo";')).toEqual({
    calls: [],
    error: {
      kind: 'sandbox',
      message: 'Too many scripts are running. Try again once one ends.',
    },
    ok: false,
    output: [],
  });

  await running;

  await Promise.all(exits);

  expect(await start('return "bar";')).toEqual({
    calls: [],
    during: { issued: 0, seq: 0 },
    ok: true,
    output: [],
    storeWrites: { delete: [], set: {} },
    value: 'bar',
  });

  await sandbox.close();
});
