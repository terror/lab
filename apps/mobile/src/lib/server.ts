import { useSyncExternalStore } from 'react';
import { Settings } from 'react-native';
import { z } from 'zod';

const KEY = 'server';

const listeners = new Set<() => void>();

let server = z.url().optional().catch(undefined).parse(Settings.get(KEY));

export function onServerChange(listener: () => void) {
  listeners.add(listener);

  return () => {
    listeners.delete(listener);
  };
}

export function currentServer() {
  if (server === undefined) {
    throw new Error('Sign in to use Lab');
  }

  return server;
}

export function setServer(next: string | undefined) {
  server = next;

  Settings.set({ [KEY]: next ?? '' });

  for (const listener of listeners) {
    listener();
  }
}

export function useServer() {
  return useSyncExternalStore(onServerChange, () => server);
}
