import { keysOf } from '@/lib/utils';
import { type Follower, type Transport, follow } from '@lab/sdk/stream';

export const LONGEST_AWAY_MS = 30_000;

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

export function overEventSource(
  url: () => string | URL,
  types: readonly string[]
): Transport {
  return ({ ended, lost, message }) => {
    const source = new EventSource(url());

    for (const type of types) {
      source.addEventListener(type, ({ data }: MessageEvent<string>) =>
        message(type, data)
      );
    }

    source.addEventListener('error', () => {
      if (source.readyState === EventSource.CLOSED) {
        ended();
      } else {
        lost();
      }
    });

    return () => source.close();
  };
}

export function whileAwake(follower: Follower, longestAway = Infinity) {
  let left: number | undefined;

  const wake = () => {
    if (document.hidden) {
      left ??= Date.now();

      return;
    }

    const stale = left !== undefined && Date.now() - left > longestAway;

    left = undefined;

    if (stale) {
      follower.reconnect();
    } else {
      follower.retryNow();
    }
  };

  document.addEventListener('visibilitychange', wake);
  window.addEventListener('online', wake);

  return () => {
    document.removeEventListener('visibilitychange', wake);
    window.removeEventListener('online', wake);
    follower.stop();
  };
}

export function followEvents<Events>(
  url: () => string | URL,
  { json, text }: Listeners<Events>,
  onDown: () => void,
  longestAway?: number
) {
  const handlers = new Map<string, (data: string) => void>();

  for (const name of keysOf(text)) {
    handlers.set(name, text[name]);
  }

  for (const name of keysOf(json)) {
    handlers.set(name, (data) =>
      json[name](JSON.parse(data) as Events[typeof name])
    );
  }

  return whileAwake(
    follow(
      overEventSource(url, [...handlers.keys()]),
      (type, data) => handlers.get(type)?.(data),
      { onDown, onError: (error) => window.reportError(error) }
    ),
    longestAway
  );
}
