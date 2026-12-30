import { openComputers } from '@lab/computer';
import { type NetworkMode, templates } from '@lab/harness';
import { expect, onTestFinished, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { openGateway } from './gateway';
import { local } from './local';

async function start(refused?: () => boolean) {
  const root = mkdtempSync(join(tmpdir(), 'computer-'));

  const computers = openComputers({ root, separate: false, token: 'foo' });

  const server = Bun.serve({ fetch: computers.fetch, port: 0 });

  const gateway = openGateway('foo', refused);

  const { listener } = gateway;

  await new Promise<void>((resolve) => {
    listener.listen(0, '127.0.0.1', resolve);
  });

  onTestFinished(async () => {
    listener.close();
    await server.stop(true);
    rmSync(root, { recursive: true });
  });

  const provider = local({
    address: server.url.href,
    gateway,
    gatewayHost: `127.0.0.1:${(listener.address() as AddressInfo).port}`,
    token: 'foo',
  });

  const saved: { mode: NetworkMode } = { mode: 'ask' };

  const computer = { name: 'foo', networkMode: async () => saved.mode };

  const run = async (
    command: string,
    options: Partial<Parameters<typeof provider.run>[1]> = {}
  ) => {
    const output: string[] = [];

    const { exitCode } = await provider.run(computer, {
      command,
      cwd: '.',
      onOutput: (chunk) => output.push(chunk),
      signal: undefined,
      timeoutMs: 10_000,
      ...options,
    });

    return { exitCode, output: output.join('') };
  };

  return { computer, provider, run, saved };
}

test('files and commands share a computer that can be reset', async () => {
  const { computer, provider, run } = await start();

  await provider.write(computer, 'bar/baz', new TextEncoder().encode('bob'));

  expect({
    file: await provider.read(computer, 'bar/baz', 2),
    missing: await provider.read(computer, 'baz', 2),
    run: await run('cat baz; exit 3', { cwd: 'bar' }),
    state: await provider.inspect('foo'),
  }).toEqual({
    file: new TextEncoder().encode('bo'),
    missing: undefined,
    run: { exitCode: 3, output: 'bob' },
    state: { createdAt: expect.any(String), state: 'stopped' },
  });

  await provider.remove('foo', 'bar');

  expect(await provider.read(computer, 'bar/baz', 2)).toBeUndefined();

  await provider.stop('foo');
  await provider.destroy('foo');

  expect(await provider.inspect('foo')).toBeUndefined();
});

test('a running command can be followed again, and stopped', async () => {
  const { run } = await start();

  const running = Promise.withResolvers<Parameters<typeof run>[1]>();

  const stopping = new AbortController();

  const first = run('echo bar; sleep 9', {
    onStart: async (command) => running.resolve({ running: command }),
    signal: stopping.signal,
  }).catch((error: Error) => error.message);

  const shown: string[] = [];

  const second = run('', {
    ...(await running.promise),
    onOutput: (chunk) => {
      shown.push(chunk);
      stopping.abort(new Error('baz'));
    },
  });

  expect({
    first: await first,
    second: (await second).exitCode,
    shown,
  }).toEqual({ first: 'baz', second: 137, shown: ['bar\n'] });

  await expect(
    run('', {
      running: { group: 'foo', id: crypto.randomUUID(), startedAt: 0 },
    })
  ).rejects.toThrow(templates.restarted);
});

test('commands reach only the sites they are allowed to', async () => {
  const { run, saved } = await start(() => false);

  const site = Bun.serve({
    fetch: async (request) =>
      new Response(`${new URL(request.url).pathname} ${await request.text()}`),
    port: 0,
  });

  onTestFinished(() => site.stop(true));

  const address = `http://localhost:${site.port}/bar`;

  const status =
    "curl -s -o /dev/null -w '%{http_connect}' https://foo.invalid";

  const read = async (command: string, sites?: string[]) =>
    (await run(command, { sites })).output;

  const asking = {
    approved: await read(status, ['foo.invalid']),
    later: await read(status),
    port: await read(`curl -s --noproxy '' ${address}`, ['localhost']),
  };

  saved.mode = 'any';

  const open = {
    forged: await read(
      `curl -s --noproxy '' -x "$(echo $http_proxy | sed s/foo/bar/)" ${address}`
    ),
    plain: await read(`curl -s --noproxy '' -d baz ${address}`),
    tunnel: await read(`curl -s --noproxy '' -p -d baz ${address}`),
  };

  saved.mode = 'none';

  expect({ asking, none: await read(status), open }).toEqual({
    asking: {
      approved: '502',
      later: '403',
      port: 'This computer isn’t allowed to reach localhost.\n',
    },
    none: '403',
    open: { forged: 'Sign in first.\n', plain: '/bar baz', tunnel: '/bar baz' },
  });
});

test('private addresses stay out of reach', async () => {
  const { run, saved } = await start();

  saved.mode = 'any';

  expect(await run("curl -s --noproxy '' http://localhost/")).toEqual({
    exitCode: 0,
    output: 'Lab can only reach public internet addresses\n',
  });
});

test('turning the internet off ends connections', async () => {
  const { computer, provider, run, saved } = await start(() => false);

  saved.mode = 'any';

  const reached = Promise.withResolvers<void>();

  const site = Bun.serve({
    fetch: () => {
      reached.resolve();

      return new Promise<Response>(() => undefined);
    },
    port: 0,
  });

  onTestFinished(() => site.stop(true));

  const waiting = run(`curl -s --noproxy '' http://localhost:${site.port}/`);

  await reached.promise;

  saved.mode = 'none';

  await provider.network(computer);

  expect(await waiting).toEqual({ exitCode: 52, output: '' });
});
