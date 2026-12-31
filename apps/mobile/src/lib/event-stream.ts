import type { ChatEvents } from '@lab/protocol/schemas';
import { createParser, type EventSourceMessage } from 'eventsource-parser';

const FIRST_RETRY_MS = 1_000;

const LONGEST_RETRY_MS = 30_000;

const LONGEST_SILENCE_MS = 60_000;

const refused = new Set([401, 403, 404]);

export type Listeners = {
  [Name in Exclude<keyof ChatEvents, 'plan'>]: (
    value: ChatEvents[Name]
  ) => void;
};

function deliver({ data, event }: EventSourceMessage, listeners: Listeners) {
  switch (event) {
    case 'ops':
      listeners.ops(JSON.parse(data) as ChatEvents['ops']);
      break;
    case 'status':
      listeners.status(data);
      break;
    case 'value':
      listeners.value(JSON.parse(data) as ChatEvents['value']);
      break;
    case undefined:
    default:
  }
}

export function followEvents(
  open: (signal: AbortSignal) => Promise<Response>,
  listeners: Listeners,
  {
    onDown,
    onRefused,
  }: { onDown: () => void; onRefused: (status: number) => void }
) {
  let failures = 0;
  let link: AbortController | undefined;
  let retry: ReturnType<typeof setTimeout> | undefined;

  const read = async (current: AbortController) => {
    let silence: ReturnType<typeof setTimeout> | undefined;

    const heard = () => {
      clearTimeout(silence);
      silence = setTimeout(() => current.abort(), LONGEST_SILENCE_MS);
    };

    const parser = createParser({
      onEvent: (message) => {
        if (link === current) {
          deliver(message, listeners);
          failures = 0;
        }
      },
    });

    try {
      heard();

      const response = await open(current.signal);

      if (refused.has(response.status)) {
        return response.status;
      }

      if (!response.ok || !response.body) {
        return undefined;
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();

      for (;;) {
        const { done, value } = await reader.read();

        if (done) {
          return undefined;
        }

        heard();
        parser.feed(decoder.decode(value, { stream: true }));
      }
    } finally {
      clearTimeout(silence);
      current.abort();
    }
  };

  const connect = () => {
    clearTimeout(retry);

    const current = new AbortController();
    const last = link;

    link = current;
    last?.abort();

    const settle = (status?: number) => {
      if (link !== current) {
        return;
      }

      if (status !== undefined) {
        link = undefined;
        onRefused(status);

        return;
      }

      onDown();

      retry = setTimeout(
        connect,
        Math.min(FIRST_RETRY_MS * 2 ** failures, LONGEST_RETRY_MS)
      );

      failures += 1;
    };

    read(current).then(settle, () => settle());
  };

  connect();

  return () => {
    const last = link;

    link = undefined;
    clearTimeout(retry);
    last?.abort();
  };
}
