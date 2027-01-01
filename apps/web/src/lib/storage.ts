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

export type UnsentKey<T> = { empty: T; name: string };

const unsent = new Map<string, unknown>();

const unstored = new Map<string, string>();

const fleeting = new Set<string>();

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

  if (fleeting.has(place)) {
    unstored.set(place, JSON.stringify(value));
    notify();

    return;
  }

  try {
    writeStored(key, value);
  } catch {
    unstored.set(place, JSON.stringify(value));
    notify();
  }
}

export function keepInMemory(key: string) {
  const place = scoped(key);
  const stored = window.localStorage.getItem(place);

  fleeting.add(place);

  if (stored !== null) {
    window.localStorage.removeItem(place);
    unstored.set(place, stored);
    notify();
  }
}

export function clearStored() {
  fleeting.clear();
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

function readUnsent<T>(place: string, empty: T) {
  return unsent.has(place) ? (unsent.get(place) as T) : empty;
}

export function changeUnsent<T>(
  { empty, name }: UnsentKey<T>,
  change: (current: T) => T
) {
  const place = scoped(name);

  setUnsent(place, change(readUnsent(place, empty)));
}

export function useUnsent<T>({
  empty,
  name,
}: UnsentKey<T>): [T, Dispatch<SetStateAction<T>>] {
  const place = scoped(name);

  const read = useCallback(() => readUnsent(place, empty), [empty, place]);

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
