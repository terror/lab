import { useMoment } from '@/lib/feel/moment';
import {
  type QueryClient,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { createAtom, useSelector } from '@tanstack/react-store';
import { useCallback, useEffect, useSyncExternalStore } from 'react';

import { call, client } from './client';
import { type Preferences, preferencesQueryOptions } from './preferences';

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

let session = createAtom<Session>(untaught);

export function resetHints() {
  session = createAtom<Session>(untaught);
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

function keepHints(queryClient: QueryClient, { hints }: Preferences) {
  queryClient.setQueryData(
    preferencesQueryOptions.queryKey,
    (current) => current && { ...current, hints }
  );
}

async function claim(id: string, queryClient: QueryClient) {
  const claiming: Session = { id, kind: 'claiming' };

  const settle = (next: Session) => {
    if (session.get() === claiming) {
      session.set(next);
    }
  };

  session.set(claiming);

  try {
    const { fresh, preferences } = await call(
      client.preferences.hints.$post({ json: { id } })
    );

    keepHints(queryClient, preferences);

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
    keepHints(queryClient, response.preferences);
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
  if (about(session.get(), id)) {
    session.set({ kind: 'spent' });
  }
}

export function useHint(id: string, eligible: boolean) {
  const queryClient = useQueryClient();
  const allowed = useMoment('discovery.hint').on;
  const { loaded, seen } = useLedger();
  const current = useSelector(session);
  const visible = useVisible();

  const ready =
    eligible &&
    loaded &&
    visible &&
    allowed &&
    current.kind === 'open' &&
    !seen.includes(id);

  useEffect(() => {
    if (ready && session.get().kind === 'open') {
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
    const taught = session.get();

    if (!shown || taught.kind !== 'teaching') {
      return undefined;
    }

    const { left } = taught;

    if (left <= 0) {
      retire();

      return undefined;
    }

    const until = Date.now() + left;

    const note = { id, retire };

    session.set({ ...taught, note });

    const timer = setTimeout(retire, left);

    return () => {
      clearTimeout(timer);

      const current = session.get();

      if (current.kind === 'teaching' && current.note === note) {
        session.set({ id, kind: 'teaching', left: until - Date.now() });
      }
    };
  }, [id, retire, shown]);

  return retire;
}

export function useCurrentNote() {
  const current = useSelector(session);

  return current.kind === 'teaching' ? current.note : undefined;
}
