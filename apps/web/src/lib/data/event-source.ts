import { assertNever } from '@lab/protocol/assert';

const FIRST_RETRY_MS = 1_000;

const LONGEST_RETRY_MS = 30_000;

export const LONGEST_AWAY_MS = 30_000;

type Link =
  | { kind: 'connected'; source: EventSource }
  | { kind: 'waiting'; timer: number };

type TextName<Events> = {
  [Name in keyof Events]: Events[Name] extends string ? Name : never;
}[keyof Events];

type Listeners<Events> = {
  json: {
    [Name in Exclude<keyof Events, TextName<Events>>]: (
      value: Events[Name]
    ) => void;
  };
  text: { [Name in TextName<Events>]: (text: string) => void };
};

function names<T extends object>(record: T) {
  return Object.keys(record) as (keyof T & string)[];
}

export function followEvents<Events>(
  url: () => string | URL,
  { json, text }: Listeners<Events>,
  onDown: () => void,
  longestAway = Infinity
) {
  let failures = 0;
  let left: number | undefined;

  const connect = (): Link => {
    const source = new EventSource(url());

    const listen = (type: string, handle: (data: string) => void) =>
      source.addEventListener(type, (event: MessageEvent<string>) => {
        try {
          handle(event.data);
          failures = 0;
        } catch (error) {
          source.close();
          link = wait();
          window.reportError(error);
          onDown();
        }
      });

    for (const name of names(text)) {
      listen(name, text[name]);
    }

    for (const name of names(json)) {
      listen(name, (data) =>
        json[name](JSON.parse(data) as Events[typeof name])
      );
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
    if (document.hidden) {
      left ??= Date.now();

      return;
    }

    const stale = left !== undefined && Date.now() - left > longestAway;

    left = undefined;

    if (stale && link.kind === 'connected') {
      link.source.close();
      link = connect();
    }

    reopen();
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
