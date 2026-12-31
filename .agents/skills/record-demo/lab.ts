import { SQL } from 'bun';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const cleanups = [];

export function onCleanup(task) {
  cleanups.push(task);
}

export async function cleanup() {
  for (const task of cleanups.splice(0).toReversed()) {
    await task().catch((error) => console.error(error));
  }
}

export const work = await mkdtemp(join(tmpdir(), 'lab-demo-'));

onCleanup(() => rm(work, { force: true, recursive: true }));

export async function run(command, cwd = work) {
  const child = Bun.spawn(command, { cwd, stderr: 'pipe', stdout: 'ignore' });
  const errors = await new Response(child.stderr).text();

  if ((await child.exited) !== 0) {
    throw new Error(`${command[0]} failed:\n${errors.slice(-2000)}`);
  }
}

export function freePort() {
  const probe = Bun.serve({ fetch: () => new Response(), port: 0 });
  const { port } = probe;

  probe.stop(true);

  return port;
}

async function database() {
  const base = new URL(
    process.env.DATABASE_URL ?? 'postgres://lab:lab@127.0.0.1:5432/lab'
  );

  if (!['127.0.0.1', 'localhost'].includes(base.hostname)) {
    throw new Error('DATABASE_URL must point at a local database');
  }

  const name = `lab_demo_${process.pid}`;
  const admin = new SQL(base.href);

  await admin.unsafe(`create database "${name}"`);

  onCleanup(async () => {
    await admin.unsafe(`drop database if exists "${name}" with (force)`);
    await admin.close();
  });

  base.pathname = `/${name}`;

  return base.href;
}

async function build(repo) {
  const web = join(work, 'web');

  await run(
    ['bunx', 'vite', 'build', '--outDir', web, '--logLevel', 'error'],
    join(repo, 'apps/web')
  );

  return web;
}

export async function serve({ demo, port, repo, signedIn = false }) {
  const origin = `http://127.0.0.1:${port}`;
  const [url, web] = await Promise.all([database(), build(repo)]);

  Object.assign(process.env, {
    AI_GATEWAY_API_KEY: 'demo',
    BETTER_AUTH_SECRET: 'demo'.repeat(8),
    DATABASE_URL: url,
    GOOGLE_CLIENT_ID: 'demo',
    GOOGLE_CLIENT_SECRET: 'demo',
    LAB_ADMIN_EMAIL: 'sam@example.com',
    LAB_ALLOWED_EMAILS: '*',
    LAB_COMPUTER_USERS: 'everyone',
    LAB_CREDENTIALS_KEY: 'demo'.repeat(8),
    LAB_ORIGIN: origin,
    LAB_STORAGE_PATH: join(work, 'lab.sqlite'),
  });

  delete process.env.SENTRY_DSN;
  delete process.env.SENTRY_WEB_DSN;

  const load = (name) => import(Bun.resolveSync(name, join(repo, 'apps/server')));
  const ai = await load('@earendil-works/pi-ai');
  const { applyMigrations, createDatabase } = await load('@lab/db');
  const migrating = createDatabase(url);

  await applyMigrations(migrating);
  await migrating.$client.close();

  const replies = [...(demo.replies ?? [])];

  const message = async (reply = 'Done.') => {
    if (typeof reply === 'string') {
      return ai.fauxAssistantMessage(reply);
    }

    if (reply.error) {
      return ai.fauxAssistantMessage('', {
        errorMessage: reply.error,
        stopReason: 'error',
      });
    }

    await Bun.sleep(reply.wait ?? 0);

    const calls = (reply.tools ?? []).map(({ arguments: args, name }) =>
      ai.fauxToolCall(name, args)
    );

    return ai.fauxAssistantMessage(
      [
        ...(reply.thinking ? [ai.fauxThinking(reply.thinking)] : []),
        ...(reply.text ? [ai.fauxText(reply.text)] : []),
        ...calls,
      ],
      calls.length > 0 ? { stopReason: 'toolUse' } : {}
    );
  };

  const faux = ai.fauxProvider({
    models: [
      {
        contextWindow: 200_000,
        id: 'anthropic/claude-sonnet-5.5',
        input: ['text', 'image'],
        name: 'Claude Sonnet 5.5',
        reasoning: true,
      },
      {
        contextWindow: 200_000,
        id: 'anthropic/claude-haiku-5.5',
        input: ['text', 'image'],
        name: 'Claude Haiku 5.5',
      },
    ],
    provider: 'vercel-ai-gateway',
    tokenSize: { max: 5, min: 2 },
    tokensPerSecond: demo.speed ?? 90,
  });

  faux.setResponses(
    Array.from({ length: 1_000 }, () => (_context, options) =>
      options?.sessionId === undefined
        ? message(demo.title ?? 'Weekend trip')
        : message(replies.shift())
    )
  );

  const source = (path) => import(join(repo, 'apps/server', path));

  (await source('src/models/models.ts')).models.setProvider(faux.provider);

  const { signIn, signInAdmin } = await source('test/auth.ts');
  const headers = await signInAdmin();

  const users = new SQL(url);

  await users`update "user" set name = 'Sam Doe'`;

  for (const [index, name] of (demo.people ?? []).entries()) {
    const email = `person-${index}@example.com`;

    await signIn({ email, emailVerified: true });
    await users`update "user" set name = ${name} where email = ${email}`;
  }

  await users.close();

  await source('src/server.ts');

  const { default: app } = await source('src/app.ts');

  const cookie = headers.get('cookie') ?? '';

  const withCookie = (request) => {
    if (request.headers.get('cookie')?.includes('session')) {
      return request;
    }

    const signed = new Request(request);

    signed.headers.set('cookie', cookie);

    return signed;
  };

  const listen = (up) =>
    Bun.serve({
      fetch: async (incoming, listener) => {
        const request = signedIn ? withCookie(incoming) : incoming;
        const { pathname } = new URL(request.url);

        if (signedIn && pathname.startsWith('/__lab/')) {
          const action = { offline, online, restart }[pathname.slice(7)];

          if (!action) {
            return new Response('Not found\n', { status: 404 });
          }

          setTimeout(action, 50);

          return new Response('ok\n');
        }

        if (/^\/(api|frame)(\/|$)/.test(pathname)) {
          return up
            ? app.fetch(request, listener)
            : Response.json({ error: 'Unavailable' }, { status: 502 });
        }

        const asset = Bun.file(join(web, pathname));

        return new Response(
          pathname !== '/' && (await asset.exists())
            ? asset
            : Bun.file(join(web, 'index.html'))
        );
      },
      hostname: '127.0.0.1',
      idleTimeout: 0,
      port,
    });

  let listening = listen(true);

  onCleanup(() => listening.stop(true));

  const relisten = async (up) => {
    await listening.stop(true);
    listening = listen(up);
  };

  const offline = () => relisten(false);

  const online = () => relisten(true);

  const restart = async () => {
    const { BACKGROUND_CONTEXT } = await load('@earendil-works/chord/context');
    const { harness } = await source('src/core/harness.ts');
    const { openLabHarness } = await source('src/runtime.ts');
    const { startPipelines } = await source('src/pipelines.ts');

    await offline();
    await harness().close(BACKGROUND_CONTEXT);
    await openLabHarness();
    startPipelines();
    harness().resume();
    await online();
  };

  return {
    api: async (method, path, body) => {
      const response = await fetch(`${origin}/api${path}`, {
        body: body && JSON.stringify(body),
        headers: { 'content-type': 'application/json', cookie, origin },
        method,
      });

      if (!response.ok) {
        throw new Error(`${method} ${path} answered ${response.status}`);
      }

      return response.status === 204 ? undefined : response.json();
    },
    cookie,
    offline,
    online,
    origin,
    restart,
  };
}
