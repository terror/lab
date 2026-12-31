import type { z } from 'zod';

const CACHE_LIMIT = 500;

export async function fetchLive<T>(address: string, schema: z.ZodType<T>) {
  const response = await fetch(address, {
    signal: AbortSignal.timeout(10_000),
  });

  if (!response.ok) {
    throw new Error(`${new URL(address).host} answered ${response.status}`);
  }

  return schema.parse(await response.json());
}

export function keepFresh<Query, T>(
  freshMs: number,
  keyOf: (query: Query) => string,
  read: (query: Query) => Promise<T>
) {
  const cached = new Map<string, { at: number; value: Promise<T> }>();

  return async (query: Query) => {
    const key = keyOf(query);

    const kept = cached.get(key);

    if (kept && Date.now() - kept.at < freshMs) {
      return kept.value;
    }

    const value = read(query);

    cached.delete(key);
    cached.set(key, { at: Date.now(), value });

    for (const oldest of [...cached.keys()].slice(0, -CACHE_LIMIT)) {
      cached.delete(oldest);
    }

    try {
      return await value;
    } catch (error) {
      if (cached.get(key)?.value === value) {
        cached.delete(key);
      }

      throw error;
    }
  };
}
