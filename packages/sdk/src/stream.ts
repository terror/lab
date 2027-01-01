import { createParser } from 'eventsource-parser';

const FIRST_RETRY_MS = 1_000;

const LONGEST_RETRY_MS = 30_000;

const LONGEST_SILENCE_MS = 60_000;

const refusals = new Set([401, 403, 404]);

type Heard = {
  // A status means that asking again won't help.
  ended: (refused?: number) => void;
  // The transport is trying again by itself.
  lost: () => void;
  message: (type: string, data: string) => void;
};

export type Transport = (heard: Heard) => () => void;

export type Follower = {
  reconnect: () => void;
  retryNow: () => void;
  stop: () => void;
};

export function overFetch(
  open: (signal: AbortSignal) => Promise<Response>
): Transport {
  return ({ ended, message }) => {
    const link = new AbortController();

    let silence: ReturnType<typeof setTimeout> | undefined;

    const alive = () => {
      clearTimeout(silence);
      silence = setTimeout(() => link.abort(), LONGEST_SILENCE_MS);
    };

    const read = async () => {
      const parser = createParser({
        onEvent: ({ data, event }) => message(event ?? 'message', data),
      });

      try {
        alive();

        const response = await open(link.signal);

        if (refusals.has(response.status)) {
          return response.status;
        }

        if (!response.ok || !response.body) {
          return undefined;
        }

        const body: ReadableStream<Uint8Array> = response.body;

        const reader = body.getReader();

        const decoder = new TextDecoder();

        for (;;) {
          const { done, value } = await reader.read();

          if (done) {
            return undefined;
          }

          alive();
          parser.feed(decoder.decode(value, { stream: true }));
        }
      } finally {
        clearTimeout(silence);
        link.abort();
      }
    };

    read().then(ended, () => ended());

    return () => link.abort();
  };
}

export function follow(
  transport: Transport,
  handle: (type: string, data: string) => void,
  {
    onDown,
    onError,
    onRefused,
  }: {
    onDown: () => void;
    onError?: (error: unknown) => void;
    onRefused?: (status: number) => void;
  }
): Follower {
  let failures = 0;
  let close: (() => void) | undefined;
  let current: object | undefined;
  let retry: ReturnType<typeof setTimeout> | undefined;

  const drop = () => {
    const last = close;

    close = undefined;
    current = undefined;
    clearTimeout(retry);
    retry = undefined;
    last?.();
  };

  const wait = () => {
    drop();

    retry = setTimeout(
      connect,
      Math.min(FIRST_RETRY_MS * 2 ** failures, LONGEST_RETRY_MS)
    );

    failures += 1;
    onDown();
  };

  const connect = () => {
    drop();

    const link = {};

    current = link;

    close = transport({
      ended: (refused) => {
        if (current !== link) {
          return;
        }

        if (refused === undefined || !onRefused) {
          wait();
        } else {
          drop();
          onRefused(refused);
        }
      },
      lost: () => {
        if (current === link) {
          onDown();
        }
      },
      message: (type, data) => {
        if (current !== link) {
          return;
        }

        try {
          handle(type, data);
          failures = 0;
        } catch (error) {
          wait();
          onError?.(error);
        }
      },
    });
  };

  connect();

  return {
    reconnect: connect,
    retryNow: () => {
      if (retry !== undefined) {
        connect();
      }
    },
    stop: drop,
  };
}
