export function within(ms: number, signal: AbortSignal | undefined) {
  const timeout = AbortSignal.timeout(ms);

  return signal ? AbortSignal.any([timeout, signal]) : timeout;
}

export function checkKey({ status }: Response, service: string) {
  if (status === 401 || status === 403) {
    throw new Error(
      `${service} rejected the API key. The user can update it in Settings → Providers.`
    );
  }
}
