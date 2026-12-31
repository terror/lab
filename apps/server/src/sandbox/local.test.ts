import { openComputers, openRelay } from '@lab/computer';
import { type NetworkMode, templates } from '@lab/harness';
import { expect, onTestFinished, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import {
  type AddressInfo,
  type ListenOptions,
  type Server,
  connect,
  createServer,
} from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { type Site, openGateway } from './gateway';
import { local } from './local';
import { readServerName } from './server-name';

async function listen(server: Server, options: ListenOptions) {
  await new Promise<void>((resolve) => {
    server.listen(options, resolve);
  });

  onTestFinished(() => void server.close());
}

async function start(reach?: Parameters<typeof openGateway>[1]) {
  const root = mkdtempSync(join(tmpdir(), 'lab-'));

  const [unix, gatewayPath] = [join(root, 'server'), join(root, 'gateway')];

  const computers = openComputers({ root, separate: false });

  const server = Bun.serve({ fetch: computers.fetch, unix });

  onTestFinished(async () => {
    await server.stop(true);
    rmSync(root, { recursive: true });
  });

  const gateway = openGateway('foo', reach);

  const relay = openRelay(gatewayPath);

  await listen(gateway.listener, { path: gatewayPath });
  await listen(relay, { host: '127.0.0.1', port: 0 });

  const provider = local({
    gateway,
    relay: `127.0.0.1:${(relay.address() as AddressInfo).port}`,
    unix,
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

async function startWeb(respond: (request: Request) => Promise<Response>) {
  const web = Bun.serve({ fetch: respond, port: 0 });

  onTestFinished(() => web.stop(true));

  const reached: Site[] = [];

  const started = await start(async ({ host, port, tls }) => {
    reached.push({ host, port, tls });

    return connect({ host: '127.0.0.1', port: web.port ?? 0 });
  });

  return { ...started, reached };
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

function stopped(name: string) {
  return `\n[Lab stopped this command from reaching ${name}. If it can’t do without, run it again with ${name} in sites, and the user is asked first.]\n`;
}

test('commands reach only what they are allowed to', async () => {
  const { reached, run, saved } = await startWeb(
    async (request) =>
      new Response(
        `${request.method} ${request.headers.get('host')} ${await request.text()}`
      )
  );

  const read = async (command: string, sites?: string[]) =>
    (await run(`curl -s ${command}`, { sites })).output;

  const status = "-o /dev/null -w '%{http_connect}'";

  const asking = {
    approved: await read('-d bar http://foo.com', ['foo.com']),
    clone: await read('-d bar http://github.com/foo/bar/git-upload-pack'),
    download: await read('-H "Host: foo.com" http://registry.npmjs.org/foo'),
    forged: await read(
      '-x "$(echo $http_proxy | sed s/foo/bar/)" http://github.com'
    ),
    later: await read('http://foo.com'),
    package: await read(`${status} https://pypi.org`),
    port: await read(`${status} https://pypi.org:22`),
    push: await read('-d bar http://github.com/foo/bar/git-receive-pack'),
  };

  saved.mode = 'any';

  const open = await read('-p -d bar http://foo.com:8080');

  saved.mode = 'none';

  const none = await read(`${status} https://pypi.org`);

  expect({ asking, none, open, reached }).toEqual({
    asking: {
      approved: 'POST foo.com bar',
      clone: 'POST github.com bar',
      download: 'GET registry.npmjs.org ',
      forged: 'Sign in first.\n',
      later: `This computer isn’t allowed to reach foo.com.\n${stopped('foo.com')}`,
      package: '200',
      port: `403${stopped('pypi.org')}`,
      push: `This computer can only download from github.com.\n${stopped('github.com')}`,
    },
    none: '403',
    open: 'POST foo.com:8080 bar',
    reached: [
      { host: 'foo.com', port: 80, tls: false },
      { host: 'github.com', port: 443, tls: true },
      { host: 'registry.npmjs.org', port: 443, tls: true },
      { host: 'pypi.org', port: 443, tls: false },
      { host: 'foo.com', port: 8080, tls: false },
    ],
  });
});

test('a connection carries only the site it was opened for', async () => {
  const names: (string | undefined)[] = [];

  const web = createServer((socket) => {
    socket.once('data', (hello: Buffer) => {
      names.push(readServerName(hello));
      socket.destroy();
    });
  });

  await listen(web, { host: '127.0.0.1', port: 0 });

  const { port } = web.address() as AddressInfo;

  const { run } = await start(async () => connect({ host: '127.0.0.1', port }));

  const sites = ['bar.com'];

  await run('curl -s https://pypi.org');
  await run('curl -s https://bar.com', { sites });
  await run('curl -s -p http://bar.com', { sites });
  await run('curl -s --connect-to foo.com::pypi.org: https://foo.com');

  expect(names).toEqual(['pypi.org', 'bar.com']);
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
  const reached = Promise.withResolvers<void>();

  const { computer, provider, run, saved } = await startWeb(() => {
    reached.resolve();

    return new Promise<Response>(() => undefined);
  });

  saved.mode = 'any';

  const waiting = run('curl -s http://foo.com');

  await reached.promise;

  saved.mode = 'none';

  await provider.network(computer);

  expect(await waiting).toEqual({ exitCode: 52, output: '' });
});
