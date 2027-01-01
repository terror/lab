import { Hono } from 'hono';
import { z } from 'zod';

import { requireUser } from '../account/auth';
import { commands } from '../http/command';
import { offeredCommands } from '../http/offered';
import * as client from './client' with { type: 'text' };
import { generateSdk } from './generate';

const source = z.object({ default: z.string() }).parse(client).default;

const sdkGet = commands(
  'Get the TypeScript SDK',
  z.object({ code: z.string() }),
  {
    about: 'Get a TypeScript file for using Lab in your own scripts',
    name: 'sdk_get',
    show: ({ code }) => code.trimEnd(),
  }
);

const sdk = new Hono().get('/', sdkGet, requireUser, async (c) =>
  c.json({ code: generateSdk(source, (await offeredCommands()).routed) })
);

export default sdk;
