import { getBunServer } from '@hono/bun';
import type { Context } from 'hono';
import { type SSEStreamingApi, streamSSE } from 'hono/streaming';

const HEARTBEAT_MS = 25_000;

const RETRY_MS = 1_000;

const open = new Map<AbortController, SSEStreamingApi>();

export type BunServer = {
  timeout(request: Request, seconds: number): void;
};

export function onAbort(signal: AbortSignal, run: () => void) {
  if (signal.aborted) {
    run();
  } else {
    signal.addEventListener('abort', run, { once: true });
  }
}

export function endStreams() {
  for (const [closed, stream] of open) {
    void stream.write(`retry: ${RETRY_MS}\n\n`);
    closed.abort();
  }
}

export function eventSender<Events>(stream: SSEStreamingApi) {
  return <Name extends keyof Events & string>(
    event: Name,
    data: Events[Name]
  ) =>
    stream.writeSSE({
      data: typeof data === 'string' ? data : JSON.stringify(data),
      event,
    });
}

export function liveStream(
  c: Context,
  closed: AbortController,
  allowed: (headers: Headers) => Promise<boolean>,
  run: (stream: SSEStreamingApi, signal: AbortSignal) => Promise<void>
) {
  getBunServer<BunServer | undefined>(c)?.timeout(c.req.raw, 0);

  return streamSSE(c, async (stream) => {
    stream.onAbort(() => closed.abort());

    open.set(closed, stream);

    onAbort(closed.signal, () => open.delete(closed));

    const beat = async () => {
      if (await allowed(c.req.raw.headers).catch(() => false)) {
        await stream.write(': ping\n\n');
      } else {
        closed.abort();
      }
    };

    const heartbeat = setInterval(() => {
      void beat();
    }, HEARTBEAT_MS);

    try {
      await run(stream, closed.signal);
    } finally {
      clearInterval(heartbeat);
      closed.abort();
    }
  });
}
