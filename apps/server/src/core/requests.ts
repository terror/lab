export function within(ms: number, signal: AbortSignal | undefined) {
  const timeout = AbortSignal.timeout(ms);

  return signal ? AbortSignal.any([timeout, signal]) : timeout;
}

export async function unlessStopped<T>(
  work: Promise<T>,
  signal: AbortSignal | null | undefined
) {
  if (!signal) {
    return work;
  }

  const stopped = Promise.withResolvers<never>();

  const stop = () => stopped.reject(signal.reason);

  signal.addEventListener('abort', stop, { once: true });

  if (signal.aborted) {
    stop();
  }

  try {
    return await Promise.race([stopped.promise, work]);
  } finally {
    signal.removeEventListener('abort', stop);
  }
}

export function checkKey({ status }: Response, service: string) {
  if (status === 401 || status === 403) {
    throw new Error(
      `${service} rejected the API key. The user can update it in Settings → Providers.`
    );
  }
}
