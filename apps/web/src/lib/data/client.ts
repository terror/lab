import { call, hasStatus } from '@lab/sdk/call';
import type { AppType } from '@lab/server';
import { type ClientResponse, DetailedError, hc } from 'hono/client';

export { call, hasStatus };

export const client = hc<AppType>(`${window.location.origin}/api`);

export async function loadFile(url: string, signal: AbortSignal) {
  const response = await fetch(url, { signal });

  if (!response.ok) {
    throw new Error('Couldn’t load this file.', {
      cause: new DetailedError(response.statusText, {
        statusCode: response.status,
      }),
    });
  }

  return response;
}

export function fieldMessage(error: Error | null, statuses: readonly number[]) {
  const { cause } = error ?? {};

  return cause instanceof DetailedError &&
    statuses.some((status) => status === cause.statusCode)
    ? error?.message
    : undefined;
}

export async function callIfFound<T extends ClientResponse<unknown>>(
  response: Promise<T>
) {
  try {
    return await call(response);
  } catch (error) {
    if (hasStatus(error, 404)) {
      return null;
    }

    throw error;
  }
}
