import {
  type Dispatch,
  type SetStateAction,
  useCallback,
  useMemo,
  useSyncExternalStore,
} from 'react';
import { z } from 'zod';

const prefix = 'lab:';

const userKey = `${prefix}user`;

let user: string | undefined;

type Area = 'device' | 'tab';

const areas = {
  device: () => window.localStorage,
  tab: () => window.sessionStorage,
} satisfies Record<Area, () => Storage>;

const listeners = new Set<() => void>();

const unsent = new Map<string, unknown>();

const unstored = new Map<string, string>();

function subscribeStorage(listener: () => void) {
  listeners.add(listener);
  window.addEventListener('storage', listener);

  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', listener);
  };
}

function parse<T>(raw: string | null, schema: z.ZodType<T>, fallback: T) {
  if (raw === null) {
    return fallback;
  }

  try {
    return schema.safeParse(JSON.parse(raw)).data ?? fallback;
  } catch {
    return fallback;
  }
}

function scoped(key: string, id = user) {
  return `${prefix}${id}:${key}`;
}

function getItem(key: string, area: Area = 'device') {
  if (user === undefined) {
    return null;
  }

  const place = scoped(key);
  const kept = area === 'device' ? unstored.get(place) : undefined;

  return kept ?? areas[area]().getItem(place);
}

export function setStorageUser(id: string) {
  if (window.localStorage.getItem(userKey) === null) {
    clearStored();
  }

  window.localStorage.setItem(userKey, JSON.stringify(id));

  const before = user;

  user = id;

  return () => {
    user = before;
  };
}

function notify() {
  for (const listener of listeners) {
    listener();
  }
}

export function readStored<T>(
  key: string,
  schema: z.ZodType<T>,
  fallback: T,
  area?: Area
) {
  return parse(getItem(key, area), schema, fallback);
}

export function readLastStored<T>(
  key: string,
  schema: z.ZodType<T>,
  fallback: T
) {
  const { localStorage } = window;

  const last = parse(localStorage.getItem(userKey), z.string(), '');

  return parse(localStorage.getItem(scoped(key, last)), schema, fallback);
}

export function writeStored(
  key: string,
  value: unknown,
  area: Area = 'device'
) {
  if (user === undefined) {
    return;
  }

  areas[area]().setItem(scoped(key), JSON.stringify(value));
  notify();
}

export function keepStored(key: string, value: unknown) {
  const place = scoped(key);

  unstored.delete(place);

  try {
    writeStored(key, value);
  } catch {
    unstored.set(place, JSON.stringify(value));
    notify();
  }
}

export function clearStored() {
  unsent.clear();
  unstored.clear();

  for (const area of Object.values(areas)) {
    const storage = area();

    for (const key of Object.keys(storage)) {
      if (key.startsWith(prefix)) {
        storage.removeItem(key);
      }
    }
  }

  notify();
}

export function removeStored(key: string) {
  const place = scoped(key);

  unstored.delete(place);
  window.localStorage.removeItem(place);
  notify();
}

export function usePersistentState<T>(
  key: string,
  schema: z.ZodType<T>,
  fallback: T
) {
  const raw = useSyncExternalStore(subscribeStorage, () => getItem(key));

  const value = useMemo(
    () => parse(raw, schema, fallback),
    [raw, schema, fallback]
  );

  const setValue = useCallback(
    (next: T) => {
      if (next === fallback) {
        removeStored(key);
      } else {
        keepStored(key, next);
      }
    },
    [fallback, key]
  );

  return [value, setValue] as const;
}

function setUnsent(place: string, value: unknown) {
  if (value === undefined) {
    unsent.delete(place);
  } else {
    unsent.set(place, value);
  }

  notify();
}

export function settleUnsent(key: string, sent: string) {
  const place = scoped(key);
  const value = unsent.get(place);

  if (typeof value === 'string' && value.trim() === sent) {
    setUnsent(place, undefined);
  }
}

function readUnsent<T>(place: string, fallback: T) {
  return unsent.has(place) ? (unsent.get(place) as T) : fallback;
}

export function changeUnsent<T>(
  key: string,
  fallback: T,
  change: (current: T) => T
) {
  const place = scoped(key);

  setUnsent(place, change(readUnsent(place, fallback)));
}

export function useUnsent<T>(
  key: string,
  fallback: T
): [T, Dispatch<SetStateAction<T>>] {
  const place = scoped(key);

  const read = useCallback(
    () => readUnsent(place, fallback),
    [fallback, place]
  );

  const setValue = useCallback(
    (next: SetStateAction<T>) =>
      setUnsent(
        place,
        typeof next === 'function' ? (next as (current: T) => T)(read()) : next
      ),
    [place, read]
  );

  return [useSyncExternalStore(subscribeStorage, read), setValue];
}
