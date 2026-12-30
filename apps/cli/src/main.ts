#!/usr/bin/env bun
import { createInterface } from 'node:readline';
import { Writable } from 'node:stream';

import { run } from './cli';
import { openLab } from './lab';

const WAITING_MS = 1_000;

function waiting() {
  if (!process.stderr.isTTY) {
    return () => undefined;
  }

  let shown = false;

  const timer = setTimeout(() => {
    shown = true;
    process.stderr.write('Working…');
  }, WAITING_MS);

  return () => {
    clearTimeout(timer);

    if (shown) {
      shown = false;
      process.stderr.write('\r\u001B[K');
    }
  };
}

const ready = waiting();

function prompter() {
  let hidden = false;

  const output = new Writable({
    write: (chunk: Uint8Array, _encoding, done) => {
      if (!hidden) {
        process.stderr.write(chunk);
      }

      done();
    },
  });

  const lines = createInterface({
    input: process.stdin,
    output,
    terminal: process.stdin.isTTY,
  })[Symbol.asyncIterator]();

  return async (label: string, secret = false) => {
    process.stderr.write(`${label}: `);

    hidden = secret;

    const { done, value } = await lines.next();

    hidden = false;

    if (secret) {
      process.stderr.write('\n');
    }

    return done ? '' : value.trim();
  };
}

let ask: ReturnType<typeof prompter> | undefined;

const lab = openLab({
  ask: async (label, secret) => {
    ready();

    ask ??= prompter();

    return ask(label, secret);
  },
  input: () => Bun.stdin.text(),
});

async function leave(code: number) {
  ready();

  await lab.end().catch(() => undefined);

  process.exit(code);
}

async function finish(code: number) {
  await new Promise<void>((resolve) => {
    process.stdout.end(resolve);
  });

  await leave(code);
}

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => void leave(130));
}

try {
  let last = '\n';

  for await (const chunk of run(process.argv.slice(2), lab)) {
    if (chunk) {
      ready();
    }

    process.stdout.write(chunk);

    last = chunk || last;
  }

  if (!last.endsWith('\n')) {
    process.stdout.write('\n');
  }

  await finish(0);
} catch (error) {
  console.error(
    `error: ${error instanceof Error ? error.message : String(error)}`
  );

  await finish(1);
}
