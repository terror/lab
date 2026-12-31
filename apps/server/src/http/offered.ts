import type { Hono } from 'hono';

import { routedCommands } from './commands';

type Routed = Awaited<ReturnType<typeof routedCommands>>;

type Offer = {
  app: Hono;
  commands: Routed[number]['command'][];
  routed: Routed;
};

const offer: { app?: Hono; ready?: Promise<Offer> } = {};

export function offerCommands(app: Hono) {
  offer.app = app;
}

async function prepare(app = offer.app): Promise<Offer> {
  if (!app) {
    throw new Error('Lab has no commands yet');
  }

  const routed = await routedCommands(app);

  return { app, commands: routed.map(({ command }) => command), routed };
}

export function offeredCommands() {
  offer.ready ??= prepare();

  return offer.ready;
}
