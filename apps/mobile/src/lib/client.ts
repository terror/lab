import type { AppType } from '@lab/server';
import {
  type ClientResponse,
  DetailedError,
  hc,
  parseResponse,
} from 'hono/client';
import { z } from 'zod';

import { authClient, origin } from './auth';

const detailSchema = z.object({ data: z.object({ error: z.string() }) });

export const client = hc<AppType>(`${origin}/api`, {
  headers: async () => ({ cookie: await authClient.getCookie() }),
  init: { credentials: 'omit' },
});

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

    const { data: detail } = detailSchema.safeParse(error.detail);

    throw new Error(detail?.data.error ?? 'Couldn’t finish that. Try again.', {
      cause: error,
    });
  }
}
