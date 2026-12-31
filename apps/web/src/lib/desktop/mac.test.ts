import { FakeEventSource, sent, stubFetch } from '@/test/helpers';
import { afterEach, expect, onTestFinished, test, vi } from 'vitest';

import { connectMac } from './mac';

const mac = { folder: '/foo', id: 'foo', name: 'bar' };

afterEach(() => {
  delete window.labDesktop;
  vi.unstubAllGlobals();
});

function progress(detail: object) {
  window.dispatchEvent(
    new CustomEvent('lab:computer', { detail: JSON.stringify(detail) })
  );
}

function ask(request: object) {
  FakeEventSource.current?.emit('request', request);
}

function drop() {
  FakeEventSource.current?.emit('error', '');
}

test('requests are done by the Mac and answered', async () => {
  vi.stubGlobal('EventSource', FakeEventSource);

  const fetch = stubFetch(() => new Response(null, { status: 204 }));

  const answers: Record<string, unknown> = {
    computer_device: { ...mac, ask: true },
    computer_list: { lines: ['foo'], more: false },
    computer_read: 'Zm9v',
  };

  const failure = { message: 'foo', missing: true };

  const invoke = vi.fn((command: string, _args?: Record<string, unknown>) =>
    command === 'computer_write'
      ? Promise.reject(failure)
      : Promise.resolve(answers[command])
  );

  window.labDesktop = { invoke };

  const stop = connectMac('foo', () => {});

  await expect.poll(() => FakeEventSource.current).toBeDefined();

  ask({ id: 'list', kind: 'list', limit: 1, path: 'foo' });
  ask({ id: 'read', kind: 'read', limit: 1, path: 'foo' });
  ask({ content: '', id: 'write', kind: 'write', path: 'foo' });
  ask({ command: 'foo', id: 'run', kind: 'run', timeoutMs: 1 });
  ask({ command: 'foo', id: 'stopped', kind: 'run', timeoutMs: 1 });
  ask({ id: 'stopped', kind: 'cancel' });
  ask({ id: 'foo', kind: 'bar' });

  await expect.poll(() => sent(fetch, 'POST').length).toBe(8);

  progress({ id: 'run', output: 'Zm9v' });
  progress({ id: 'stopped', output: 'Zm9v' });
  progress({ exitCode: 0, id: 'run' });

  const path = '/api/computer/mac/requests';

  await expect
    .poll(() =>
      sent(fetch, 'POST', 'PUT')
        .map(([, url, body]) => [
          url,
          typeof body === 'string' ? JSON.parse(body) : body,
        ])
        .toSorted(([a], [b]) => String(a).localeCompare(String(b)))
    )
    .toEqual([
      [
        `${path}/foo`,
        {
          error: {
            message:
              "Lab on the user's Mac is out of date. Ask them to reopen it.",
            missing: false,
          },
        },
      ],
      [`${path}/list`, { lines: ['foo'], more: false }],
      [`${path}/read/file`, new TextEncoder().encode('foo')],
      [`${path}/run`, { asking: true }],
      [`${path}/run`, { asking: false }],
      [`${path}/run`, { output: ['Zm9v'] }],
      [`${path}/run`, { exitCode: 0 }],
      [`${path}/stopped`, { asking: true }],
      [`${path}/write`, { asking: true }],
      [`${path}/write`, { asking: false }],
      [`${path}/write`, { error: failure }],
    ]);

  stop();

  expect({
    cancelled: invoke.mock.calls.filter(
      ([command]) => command === 'computer_cancel'
    ),
    closed: FakeEventSource.current?.closed,
  }).toEqual({
    cancelled: [
      ['computer_cancel', {}],
      ['computer_cancel', { id: 'stopped' }],
      ['computer_cancel', { id: 'stopped' }],
      ['computer_cancel', {}],
    ],
    closed: true,
  });
});

test('a command whose output could not be sent is stopped and reported', async () => {
  FakeEventSource.current = undefined;

  vi.stubGlobal('EventSource', FakeEventSource);

  const output = JSON.stringify({ output: ['Zm9v'] });

  const fetch = stubFetch(
    (_url, init) =>
      new Response(null, { status: init?.body === output ? 500 : 204 })
  );

  const invoke = vi.fn((command: string, _args?: Record<string, unknown>) =>
    Promise.resolve(
      command === 'computer_device' ? { ...mac, ask: false } : undefined
    )
  );

  window.labDesktop = { invoke };

  const stop = connectMac('foo', () => {});

  onTestFinished(stop);

  await expect.poll(() => FakeEventSource.current).toBeDefined();

  ask({ command: 'foo', id: 'run', kind: 'run', timeoutMs: 1 });

  await expect
    .poll(() => invoke.mock.calls.map(([command]) => command))
    .toContain('computer_run');

  progress({ id: 'run', output: 'Zm9v' });

  await expect
    .poll(() => sent(fetch, 'POST').map(([, , body]) => body))
    .toEqual([
      output,
      JSON.stringify({
        error: {
          message:
            "The user's Mac couldn't send this command's output, so it may have partly run. Check before running it again.",
          missing: false,
        },
      }),
    ]);

  expect(invoke).toHaveBeenCalledWith('computer_cancel', { id: 'run' });
});

test('a command that ends at once is reported after it was approved', async () => {
  FakeEventSource.current = undefined;

  vi.stubGlobal('EventSource', FakeEventSource);

  const fetch = stubFetch(() => new Response(null, { status: 204 }));

  window.labDesktop = {
    invoke: vi.fn(async (command: string) => {
      if (command === 'computer_run') {
        progress({ exitCode: 0, id: 'run' });

        await new Promise((resolve) => {
          setTimeout(resolve);
        });
      }

      return command === 'computer_device' ? { ...mac, ask: true } : undefined;
    }),
  };

  onTestFinished(connectMac('foo', () => {}));

  await expect.poll(() => FakeEventSource.current).toBeDefined();

  ask({ command: 'foo', id: 'run', kind: 'run', timeoutMs: 1 });

  await expect
    .poll(() => sent(fetch, 'POST').map(([, , body]) => body))
    .toEqual([
      JSON.stringify({ asking: true }),
      JSON.stringify({ asking: false }),
      JSON.stringify({ exitCode: 0 }),
    ]);
});

test('changes that have not started when the connection drops never do', async () => {
  FakeEventSource.current = undefined;

  vi.stubGlobal('EventSource', FakeEventSource);

  const fetch = stubFetch(() => new Response(null, { status: 204 }));

  const device = Promise.withResolvers<object>();

  const invoke = vi.fn((command: string, _args?: Record<string, unknown>) =>
    command === 'computer_device' ? device.promise : Promise.resolve()
  );

  window.labDesktop = { invoke };

  onTestFinished(connectMac('foo', () => {}));

  await expect.poll(() => FakeEventSource.current).toBeDefined();

  ask({ command: 'foo', id: 'run', kind: 'run', timeoutMs: 1 });
  ask({ content: '', id: 'write', kind: 'write', path: 'foo' });

  drop();

  device.resolve({ ...mac, ask: false });

  await expect
    .poll(() => invoke.mock.calls)
    .toEqual([
      ['computer_cancel', {}],
      ['computer_device', {}],
      ['computer_device', {}],
      ['computer_cancel', { id: 'run' }],
      ['computer_cancel', { id: 'write' }],
      ['computer_cancel', {}],
      ['computer_cancel', { id: 'run' }],
      ['computer_cancel', { id: 'write' }],
    ]);

  expect(sent(fetch, 'POST')).toEqual([]);
});
