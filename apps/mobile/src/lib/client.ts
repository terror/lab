import type { AppType } from '@lab/server';
import {
  type ClientResponse,
  DetailedError,
  hc,
  parseResponse,
} from 'hono/client';
import { z } from 'zod';

import { currentServer, setServer } from './server';

const detailSchema = z.object({ data: z.object({ error: z.string() }) });

export function connect(server: string) {
  return hc<AppType>(`${server}/api`);
}

export function client() {
  return connect(currentServer());
}

export async function call<T extends ClientResponse<unknown>>(
  response: Promise<T>
) {
  try {
    return await parseResponse(response);
  } catch (error) {
    if (!(error instanceof DetailedError)) {
      throw new Error(
        'Couldn’t reach Lab. Check your connection and try again.',
        { cause: error }
      );
    }

    if (error.statusCode === 401) {
      setServer(undefined);
    }

    const { data: detail } = detailSchema.safeParse(error.detail);

    throw new Error(detail?.data.error ?? 'Couldn’t finish that. Try again.', {
      cause: error,
    });
  }
}
