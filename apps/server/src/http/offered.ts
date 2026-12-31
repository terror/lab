import type { Hono } from 'hono';

import { listCommands } from './commands';

type Offer = {
  app: Hono;
  commands: Awaited<ReturnType<typeof listCommands>>;
};

const offer: { app?: Hono; ready?: Promise<Offer> } = {};

export function offerCommands(app: Hono) {
  offer.app = app;
}

async function prepare(app = offer.app): Promise<Offer> {
  if (!app) {
    throw new Error('Lab has no commands yet');
  }

  return { app, commands: await listCommands(app) };
}

export function offeredCommands() {
  offer.ready ??= prepare();

  return offer.ready;
}
