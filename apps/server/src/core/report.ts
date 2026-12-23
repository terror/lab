import * as Sentry from '@sentry/bun';
import { DrizzleQueryError } from 'drizzle-orm';

const failedQuery = /^(Failed query: [\s\S]*?)\nparams: [\s\S]*$/;

export function withoutParams(message: string) {
  return message.replace(failedQuery, '$1');
}

function printable(error: unknown) {
  return error instanceof DrizzleQueryError
    ? new Error(withoutParams(error.message), { cause: error.cause })
    : error;
}

export function report(
  error: unknown,
  message?: string,
  extra?: Record<string, unknown>
) {
  console.error(...(message ? [message] : []), printable(error));

  Sentry.captureException(error, { extra });
}
