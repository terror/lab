import type { z } from 'zod';

import { connectedServer } from './server';

export async function ask<T>(path: string, schema: z.ZodType<T>) {
  const server = await connectedServer();

  if (server === undefined) {
    return undefined;
  }

  const response = await fetch(`${server}/api${path}`, {
    credentials: 'include',
  }).catch(() => undefined);

  const body: unknown = response?.ok
    ? await response.json().catch(() => undefined)
    : undefined;

  const { data } = schema.safeParse(body);

  return data === undefined ? undefined : { data, server };
}
