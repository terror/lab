#!/usr/bin/env bun

import { resolve } from 'node:path';
import { parseArgs } from 'node:util';

import { cleanup, freePort, serve } from './lab.ts';

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: {
    port: { type: 'string' },
    repo: { default: '.', type: 'string' },
  },
});

const [scriptPath] = positionals;
const { default: demo } = scriptPath ? await import(resolve(scriptPath)) : { default: {} };

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, async () => {
    await cleanup();
    process.exit();
  });
}

try {
  const server = await serve({
    demo,
    port: Number(values.port ?? freePort()),
    repo: resolve(values.repo),
    signedIn: true,
  });

  const path = await demo.setup?.(server);

  console.log(`ready at ${server.origin}${typeof path === 'string' ? path : '/'}`);
} catch (error) {
  console.error(error);
  await cleanup();
  process.exit(1);
}
