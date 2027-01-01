import { type ClientResponse, DetailedError, parseResponse } from 'hono/client';
import { z } from 'zod';

const detailSchema = z.object({ data: z.object({ error: z.string() }) });

function statusOf(error: unknown) {
  return error instanceof Error && error.cause instanceof DetailedError
    ? Number(error.cause.statusCode)
    : undefined;
}

export function hasStatus(error: unknown, status: number) {
  return statusOf(error) === status;
}

const RETRIES = 3;

export function retryCall(failures: number, error: Error) {
  const status = statusOf(error) ?? 0;

  const permanent = status >= 400 && status < 500 && status !== 429;

  return failures < RETRIES && !permanent;
}

export async function call<T extends ClientResponse<unknown>>(
  response: Promise<T>
) {
  try {
    return await parseResponse(response);
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      throw error;
    }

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
