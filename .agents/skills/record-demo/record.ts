#!/usr/bin/env bun

import { SQL } from 'bun';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';

const DENSITY = 1.5;
const FPS = 60;
const GLIDE = 550;
const MARGIN = 40;
const RAMP = 700;
const STRIP = 84;
const TAIL = 1200;
const TITLE_BAR = 34;

const KEYCAPS = {
  Alt: '⌥',
  ArrowDown: '↓',
  ArrowLeft: '←',
  ArrowRight: '→',
  ArrowUp: '↑',
  Backspace: '⌫',
  Control: '⌃',
  Enter: '↩',
  Escape: 'esc',
  Meta: '⌘',
  Shift: '⇧',
  Tab: '⇥',
};

function fail(message) {
  console.error(`error: ${message}`);
  process.exit(1);
}

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: { repo: { default: '.', type: 'string' } },
});

const [scriptPath, outputPath] = positionals;

if (!scriptPath || !outputPath?.endsWith('.mp4')) {
  fail('usage: record.ts DEMO.ts OUTPUT.mp4 [--repo CHECKOUT]');
}

if (!Bun.which('ffmpeg')) {
  fail('`ffmpeg` not found');
}

const repo = resolve(values.repo);
const output = resolve(outputPath);
const work = await mkdtemp(join(tmpdir(), 'lab-demo-'));
const { default: demo } = await import(resolve(scriptPath));
const { height, width } = { height: 720, width: 1120, ...demo.size };
const theme = demo.theme ?? 'light';
const cleanups = [() => rm(work, { force: true, recursive: true })];

async function cleanup() {
  for (const task of cleanups.toReversed()) {
    await task().catch((error) => console.error(error));
  }
}

function freePort() {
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

  cleanups.push(async () => {
    await admin.unsafe(`drop database if exists "${name}" with (force)`);
    await admin.close();
  });

  base.pathname = `/${name}`;

  return base.href;
}

async function build() {
  const web = join(work, 'web');

  await run(
    ['bunx', 'vite', 'build', '--outDir', web, '--logLevel', 'error'],
    join(repo, 'apps/web')
  );

  return web;
}

async function serve(port) {
  const origin = `http://127.0.0.1:${port}`;
  const [url, web] = await Promise.all([database(), build()]);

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

  const listen = (up) =>
    Bun.serve({
      fetch: async (request, listener) => {
        const { pathname } = new URL(request.url);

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

  cleanups.push(() => listening.stop(true));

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
    cookie: headers.get('cookie') ?? '',
    offline,
    online,
    origin,
    restart,
  };
}

const dark = theme === 'dark';

const stage = `<!doctype html>
<meta charset="utf-8">
<style>
  * { box-sizing: border-box; margin: 0 }
  body {
    background: ${dark ? 'linear-gradient(#2b2b30, #161618)' : 'linear-gradient(#f4f4f6, #dcdce2)'};
    font: 500 19px system-ui;
    height: 100vh;
    overflow: hidden;
  }
  #camera {
    left: ${MARGIN}px;
    position: absolute;
    top: ${MARGIN}px;
    transform-origin: 0 0;
    transition: transform ${RAMP}ms cubic-bezier(0.65, 0, 0.35, 1);
  }
  #window {
    background: ${dark ? '#1c1c1f' : '#fff'};
    border-radius: 12px;
    box-shadow: 0 0 0 1px ${dark ? '#ffffff2e' : '#0000001f'}, 0 24px 60px ${dark ? '#000000b0' : '#00000038'};
    height: ${height + TITLE_BAR}px;
    overflow: hidden;
    position: relative;
    width: ${width}px;
  }
  #lights { display: flex; gap: 8px; height: ${TITLE_BAR}px; padding: 11px 14px }
  #lights i { border-radius: 50%; height: 12px; width: 12px }
  iframe { border: 0; display: block; height: ${height}px; width: ${width}px }
  #cursor {
    left: 0;
    pointer-events: none;
    position: absolute;
    top: ${TITLE_BAR}px;
    transform: translate(${width * 0.62}px, ${height * 0.55}px);
    transition: transform ${GLIDE}ms cubic-bezier(0.45, 0, 0.15, 1);
  }
  #cursor svg { display: block; filter: drop-shadow(0 2px 3px #0006); height: 26px; transition: transform 90ms; width: 26px }
  #cursor.down svg { transform: scale(0.84) }
  .ripple {
    animation: ripple 450ms ease-out forwards;
    border-radius: 50%;
    height: 44px;
    left: -22px;
    position: absolute;
    top: -22px;
    width: 44px;
  }
  @keyframes ripple {
    from { box-shadow: inset 0 0 0 3px #4c8dff; opacity: 1; transform: scale(0.2) }
    to { box-shadow: inset 0 0 0 2px #4c8dff; opacity: 0; transform: scale(1) }
  }
  #strip {
    align-items: center;
    bottom: 0;
    display: flex;
    gap: 12px;
    height: ${STRIP}px;
    justify-content: center;
    position: absolute;
    width: 100%;
  }
  .pill {
    animation: rise 250ms ease-out;
    background: #121214f0;
    border-radius: 10px;
    box-shadow: 0 0 0 1px #fff3;
    color: #fff;
    padding: 8px 16px;
    transition: opacity 250ms;
  }
  .pill.gone { opacity: 0 }
  @keyframes rise { from { opacity: 0; transform: translateY(10px) } }
</style>
<div id="camera"><div id="window">
  <div id="lights"><i style="background:#ff5f57"></i><i style="background:#febc2e"></i><i style="background:#28c840"></i></div>
  <iframe name="app"></iframe>
  <div id="cursor"><svg viewBox="0 0 20 20"><path d="M1 1v15.5l3.9-3.6 2.5 5.9 2.7-1.1-2.5-5.8h5.2z" fill="#000" stroke="#fff" stroke-linejoin="round" stroke-width="1.3"/></svg></div>
</div></div>
<div id="strip"></div>`;

async function launch(origin, cookie) {
  const { chromium } = createRequire(join(repo, 'apps/web/package.json'))(
    'playwright'
  );

  const browser = await chromium.launch();

  cleanups.push(() => browser.close());

  const context = await browser.newContext({
    colorScheme: theme,
    deviceScaleFactor: DENSITY,
    viewport: {
      height: height + TITLE_BAR + MARGIN + STRIP,
      width: width + MARGIN * 2,
    },
  });

  await context.addCookies(
    cookie.split('; ').map((pair) => {
      const split = pair.indexOf('=');

      return {
        name: pair.slice(0, split),
        url: origin,
        value: pair.slice(split + 1),
      };
    })
  );

  await context.addInitScript(() => {
    if (window !== top) {
      delete Document.prototype.startViewTransition;
    }
  });

  const page = await context.newPage();

  await page.route(`${origin}/__stage`, (route) =>
    route.fulfill({ body: stage, contentType: 'text/html' })
  );

  await page.goto(`${origin}/__stage`);

  return { context, page };
}

function director({ context, cookie, origin, page, server }) {
  const app = page.frame('app');
  const camera = { scale: 1, x: 0, y: 0 };

  let presses = 0;

  const rect = async (target) => {
    await target.waitFor({ timeout: 10_000 });
    await target.scrollIntoViewIfNeeded();

    return target.evaluate((element) => {
      const { height: tall, width: wide, x, y } = element.getBoundingClientRect();

      return { height: tall, width: wide, x, y };
    });
  };

  const point = (x, y) => [
    MARGIN + camera.x + x * camera.scale,
    MARGIN + camera.y + (y + TITLE_BAR) * camera.scale,
  ];

  const move = async (target) => {
    const { height: tall, width: wide, x, y } = await rect(target);
    const [left, top] = [x + Math.min(wide / 2, 260), y + tall / 2];

    await page.evaluate(
      ([to]) => {
        document.querySelector('#cursor').style.transform = to;
      },
      [`translate(${left}px, ${top}px)`]
    );

    await Bun.sleep(GLIDE);
    await page.mouse.move(...point(left, top), { steps: 4 });
  };

  const pill = async (text, name) => {
    await page.evaluate(
      ([label, kind]) => {
        const strip = document.querySelector('#strip');

        strip.querySelector(`[data-kind=${kind}]`)?.remove();

        if (label) {
          const element = document.createElement('div');

          element.className = 'pill';
          element.dataset.kind = kind;
          element.textContent = label;
          strip.append(element);
        }
      },
      [text, name]
    );
  };

  const click = async (target, options) => {
    await move(target);
    await Bun.sleep(80);

    await page.evaluate(() => {
      const cursor = document.querySelector('#cursor');
      const ripple = document.createElement('div');

      ripple.className = 'ripple';
      ripple.addEventListener('animationend', () => ripple.remove());
      cursor.classList.add('down');
      cursor.append(ripple);
      setTimeout(() => cursor.classList.remove('down'), 140);
    });

    await page.mouse.down(options);
    await page.mouse.up(options);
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
    app,
    caption: (text) => pill(text, 'caption'),
    click,
    context,
    move,
    offline: server.offline,
    online: server.online,
    open: async (path) => {
      await app.goto(`${origin}${path}`);
      await app.waitForLoadState('networkidle', { timeout: 5_000 }).catch(() => undefined);
    },
    page,
    press: async (keys) => {
      presses += 1;

      const press = presses;

      await pill(
        keys
          .split('+')
          .map((key) => KEYCAPS[key] ?? key.toUpperCase())
          .join(' '),
        'key'
      );

      await page.keyboard.press(keys);
      void Bun.sleep(900).then(() =>
        press === presses ? pill(undefined, 'key') : undefined
      );
    },
    restart: server.restart,
    type: async (text, delay = 45) => {
      await page.keyboard.type(text, { delay });
    },
    wait: Bun.sleep,
    zoom: async (target, scale) => {
      const view = [width + MARGIN * 2, height + TITLE_BAR + MARGIN * 2];

      if (target) {
        const box = await rect(target);
        const top = box.y + TITLE_BAR;

        const fit =
          scale ??
          Math.min(
            2,
            Math.max(
              1.25,
              Math.min(view[0] / (box.width * 1.3), view[1] / (box.height * 1.3))
            )
          );

        const clamp = (value, span, size) =>
          Math.min(MARGIN, Math.max(span - MARGIN - size * fit, value)) - MARGIN;

        Object.assign(camera, {
          scale: fit,
          x: clamp(view[0] / 2 - (box.x + box.width / 2) * fit, view[0], width),
          y: clamp(
            view[1] / 2 - (top + box.height / 2) * fit,
            view[1],
            height + TITLE_BAR
          ),
        });
      } else {
        Object.assign(camera, { scale: 1, x: 0, y: 0 });
      }

      await page.evaluate(
        ([transform]) => {
          document.querySelector('#camera').style.transform = transform;
        },
        [`translate(${camera.x}px, ${camera.y}px) scale(${camera.scale})`]
      );

      await Bun.sleep(RAMP);
    },
  };
}

async function capture(context, page) {
  const session = await context.newCDPSession(page);
  const frames = [];
  const writes = [];

  session.on('Page.screencastFrame', ({ data, metadata, sessionId }) => {
    const path = join(work, `${String(frames.length).padStart(6, '0')}.jpg`);

    frames.push({ at: metadata.timestamp, path });
    writes.push(Bun.write(path, Buffer.from(data, 'base64')));

    void session.send('Page.screencastFrameAck', { sessionId });
  });

  await session.send('Page.startScreencast', {
    everyNthFrame: 1,
    format: 'jpeg',
    quality: 92,
  });

  return async () => {
    const end = Date.now() / 1000;

    await session.send('Page.stopScreencast');
    await Promise.all(writes);

    return { end, frames };
  };
}

async function run(command, cwd = work) {
  const child = Bun.spawn(command, { cwd, stderr: 'pipe', stdout: 'ignore' });
  const errors = await new Response(child.stderr).text();

  if ((await child.exited) !== 0) {
    throw new Error(`${command[0]} failed:\n${errors.slice(-2000)}`);
  }
}

async function encode({ end, frames }) {
  const list = join(work, 'frames.txt');
  const length = end - frames[0].at;

  const lines = frames.flatMap(({ at, path }, index) => [
    `file '${path}'`,
    `duration ${Math.max((frames[index + 1]?.at ?? end) - at, 0.001).toFixed(4)}`,
  ]);

  await Bun.write(list, [...lines, `file '${frames.at(-1).path}'`].join('\n'));
  await mkdir(join(output, '..'), { recursive: true });

  await run([
    'ffmpeg', '-y', '-v', 'error', '-f', 'concat', '-safe', '0', '-i', list,
    '-vf', `fps=${FPS},scale=trunc(iw/2)*2:trunc(ih/2)*2,fade=out:st=${Math.max(length - 0.4, 0).toFixed(2)}:d=0.4`,
    '-t', length.toFixed(3), '-c:v', 'libx264', '-crf', '20', '-preset', 'slow',
    '-pix_fmt', 'yuv420p', '-movflags', '+faststart', output,
  ]);

  const sheet = output.replace(/\.mp4$/, '.png');

  await run([
    'ffmpeg', '-y', '-v', 'error', '-i', output, '-vf',
    `fps=12/${length.toFixed(3)},scale=640:-2,tile=3x4`, '-frames:v', '1', sheet,
  ]);

  const { size } = Bun.file(output);

  console.log(`${output} (${length.toFixed(1)}s, ${(size / 1e6).toFixed(1)} MB)`);
  console.log(sheet);
}

try {
  const { cookie, origin, ...server } = await serve(freePort());
  const { context, page } = await launch(origin, cookie);
  const actions = director({ context, cookie, origin, page, server });

  const state = await demo.setup?.(actions);

  await actions.open(typeof state === 'string' ? state : (demo.path ?? '/'));
  await Bun.sleep(800);

  const stop = await capture(context, page);

  await Bun.sleep(400);
  await demo.run(actions);
  await Bun.sleep(TAIL);
  await encode(await stop());
} catch (error) {
  console.error(error);
  process.exitCode = 1;
}

await cleanup();
process.exit();
