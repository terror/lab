import type { AccountType, WorkspaceType } from '@lab/server';
import {
  type ClientResponse,
  DetailedError,
  hc,
  parseResponse,
} from 'hono/client';
import { z } from 'zod';

const detailSchema = z.object({ data: z.object({ error: z.string() }) });

export const client = hc<AccountType | WorkspaceType>(
  `${window.location.origin}/api`
);

export async function call<T extends ClientResponse<unknown>>(
  response: Promise<T>
) {
  try {
    return await parseResponse(response);
  } catch (error) {
    if (error instanceof TypeError) {
      throw new Error(
        'Couldn’t reach Lab. Check your connection and try again.',
        {
          cause: error,
        }
      );
    }

    if (!(error instanceof DetailedError)) {
      throw error;
    }

    const { data: detail } = detailSchema.safeParse(error.detail);

    throw new Error(detail?.data.error ?? 'Couldn’t finish that. Try again.', {
      cause: error,
    });
  }
}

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

export function hasStatus(error: unknown, status: number) {
  return (
    error instanceof Error &&
    error.cause instanceof DetailedError &&
    error.cause.statusCode === status
  );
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
