import { useMoment } from '@/lib/feel/moment';
import {
  type QueryClient,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { useCallback, useEffect, useSyncExternalStore } from 'react';

import { call, client } from './client';
import { preferencesQueryOptions } from './preferences';

const NOTE_MS = 12_000;

export const notes: Record<string, string> = {
  plan: 'I’ll tick these off as I go.',
  project: 'Instructions here apply to every chat.',
  versions: 'Earlier versions stay, next to your message.',
};

type Note = { id: string; retire: () => void };

type Session =
  | { id: string; kind: 'claiming' }
  | { id: string; kind: 'teaching'; left: number; note?: Note }
  | { kind: 'open' }
  | { kind: 'spent' };

const untaught: Session = { kind: 'open' };

let session: Session = untaught;

const listeners = new Set<() => void>();

function enter(next: Session) {
  session = next;

  for (const listener of listeners) {
    listener();
  }
}

export function resetHints() {
  session = untaught;
}

function subscribe(listener: () => void) {
  listeners.add(listener);

  return () => {
    listeners.delete(listener);
  };
}

function useSession() {
  return useSyncExternalStore(subscribe, () => session);
}

function subscribeVisibility(listener: () => void) {
  document.addEventListener('visibilitychange', listener);

  return () => document.removeEventListener('visibilitychange', listener);
}

function useVisible() {
  return useSyncExternalStore(
    subscribeVisibility,
    () => document.visibilityState === 'visible'
  );
}

export function useLedger() {
  const { data, isPlaceholderData, isSuccess } = useQuery(
    preferencesQueryOptions
  );

  return {
    loaded: isSuccess && !isPlaceholderData,
    seen: data?.hints ?? [],
  };
}

function claimed(id: string, fresh: boolean, seen: readonly string[]): Session {
  if (fresh) {
    return { id, kind: 'teaching', left: NOTE_MS };
  }

  return seen.includes(id) ? untaught : { kind: 'spent' };
}

async function claim(id: string, queryClient: QueryClient) {
  const claiming: Session = { id, kind: 'claiming' };

  const settle = (next: Session) => {
    if (session === claiming) {
      enter(next);
    }
  };

  enter(claiming);

  try {
    const { fresh, preferences } = await call(
      client.preferences.hints.$post({ json: { id } })
    );

    queryClient.setQueryData(preferencesQueryOptions.queryKey, preferences);

    settle(claimed(id, fresh, preferences.hints));
  } catch {
    settle({ kind: 'spent' });
  }
}

async function remember(id: string, queryClient: QueryClient) {
  const response = await call(
    client.preferences.hints.$post({ json: { id } })
  ).catch(() => undefined);

  if (response) {
    queryClient.setQueryData(
      preferencesQueryOptions.queryKey,
      response.preferences
    );
  }
}

export function useSeen(id: string, when: boolean) {
  const queryClient = useQueryClient();
  const { loaded, seen } = useLedger();

  const fresh = when && loaded && !seen.includes(id);

  useEffect(() => {
    if (fresh) {
      void remember(id, queryClient);
    }
  }, [fresh, id, queryClient]);
}

function about(current: Session, id: string) {
  return 'id' in current && current.id === id ? current.kind : undefined;
}

function retireTaught(id: string) {
  if (about(session, id)) {
    enter({ kind: 'spent' });
  }
}

export function useHint(id: string, eligible: boolean) {
  const queryClient = useQueryClient();
  const allowed = useMoment('discovery.hint').on;
  const { loaded, seen } = useLedger();
  const current = useSession();
  const visible = useVisible();

  const ready =
    eligible &&
    loaded &&
    visible &&
    allowed &&
    current.kind === 'open' &&
    !seen.includes(id);

  useEffect(() => {
    if (ready && session.kind === 'open') {
      void claim(id, queryClient);
    }
  }, [id, queryClient, ready]);

  const retire = useCallback(() => retireTaught(id), [id]);

  const state = about(current, id);

  return {
    pending: ready || (eligible && state === 'claiming'),
    retire,
    show: eligible && state === 'teaching' && allowed,
  };
}

export function useNote(id: string, eligible: boolean) {
  const { retire, show } = useHint(id, eligible);
  const visible = useVisible();

  const shown = show && visible;

  useEffect(() => {
    if (!shown || session.kind !== 'teaching') {
      return undefined;
    }

    const { left } = session;

    if (left <= 0) {
      retire();

      return undefined;
    }

    const until = Date.now() + left;

    const note = { id, retire };

    enter({ ...session, note });

    const timer = setTimeout(retire, left);

    return () => {
      clearTimeout(timer);

      if (session.kind === 'teaching' && session.note === note) {
        enter({ id, kind: 'teaching', left: until - Date.now() });
      }
    };
  }, [id, retire, shown]);

  return retire;
}

export function useCurrentNote() {
  const current = useSession();

  return current.kind === 'teaching' ? current.note : undefined;
}
