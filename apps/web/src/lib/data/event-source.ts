import { assertNever } from '@lab/server/assert';
import type { ChatEvent } from '@lab/server/schemas';
const FIRST_RETRY_MS = 1_000;

const LONGEST_RETRY_MS = 30_000;

type Link =
  | { kind: 'connected'; source: EventSource }
  | { kind: 'waiting'; timer: number };

export function followEvents(
  url: string | URL,
  listeners: Record<ChatEvent, (data: string) => void>,
  onDown: () => void
) {
  let failures = 0;

  const connect = (): Link => {
    const source = new EventSource(url);

    for (const [type, listener] of Object.entries(listeners)) {
      source.addEventListener(type, (event) => {
        failures = 0;
        listener(event.data);
      });
    }

    source.addEventListener('error', () => {
      if (source.readyState === EventSource.CLOSED) {
        link = wait();
      }

      onDown();
    });

    return { kind: 'connected', source };
  };

  const wait = (): Link => {
    const delay = Math.min(FIRST_RETRY_MS * 2 ** failures, LONGEST_RETRY_MS);

    failures += 1;

    return { kind: 'waiting', timer: window.setTimeout(reopen, delay) };
  };

  const reopen = () => {
    if (link.kind === 'waiting') {
      window.clearTimeout(link.timer);
      link = connect();
    }
  };

  const wake = () => {
    if (!document.hidden) {
      reopen();
    }
  };

  let link = connect();

  document.addEventListener('visibilitychange', wake);
  window.addEventListener('online', wake);

  return () => {
    document.removeEventListener('visibilitychange', wake);
    window.removeEventListener('online', wake);

    switch (link.kind) {
      case 'connected':
        link.source.close();
        break;
      case 'waiting':
        window.clearTimeout(link.timer);
        break;
      default:
        assertNever(link);
    }
  };
}
