import { CodemodeSandbox } from '@earendil-works/pi-codemode';
import { expect, spyOn, test } from 'bun:test';

import { DeadlineSandbox, workerSlots } from './codemode';

const options = { onCall: () => undefined, seed: 0, startedAt: 0 };

test('scripts stop at their deadline', async () => {
  const sandbox = new DeadlineSandbox({ timeoutMs: 100 });

  expect(await sandbox.start('while (true) {}', options).result).toEqual({
    calls: [],
    error: { kind: 'timeout', message: 'Execution timed out after 100 ms' },
    ok: false,
    output: [],
  });

  await sandbox.close();
});

test('no script gets more than fifteen minutes', () => {
  const start = spyOn(CodemodeSandbox.prototype, 'start').mockReturnValue(
    {} as ReturnType<CodemodeSandbox['start']>
  );

  new DeadlineSandbox({ timeoutMs: 3_600_000 }).start('foo', options);

  expect(start.mock.calls).toEqual([
    ['foo', { ...options, timeoutMs: 900_000 }],
  ]);

  start.mockRestore();
});

test('scripts past the limit are refused until a running one exits', async () => {
  const exits = new Array<Promise<void>>();

  const sandbox = new DeadlineSandbox({
    acquireWorker: workerSlots(1),
    onWorkerStarted: (exited) => {
      exits.push(exited);
    },
    timeoutMs: 200,
  });

  const start = (code: string) => sandbox.start(code, options).result;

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
