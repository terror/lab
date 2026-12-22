import type { client } from '@/lib/data/client';
import { unreadChatsQueryOptions } from '@/lib/data/conversations';
import { useQuery } from '@tanstack/react-query';
import type { InferResponseType } from 'hono/client';
import { useState, useSyncExternalStore } from 'react';

type Unread = InferResponseType<typeof client.conversations.unread.$get, 200>;

type Seen = { finished: Set<string>; waiting: Set<number> };

function finishedKey({ finishedAt, id }: Unread['chats'][number]) {
  return `${id} ${finishedAt}`;
}

function seen(unread: Unread): Seen {
  return {
    finished: new Set(unread.chats.map(finishedKey)),
    waiting: new Set(unread.waiting.map(({ id }) => id)),
  };
}

function subscribe(onChange: () => void) {
  document.addEventListener('visibilitychange', onChange);

  return () => document.removeEventListener('visibilitychange', onChange);
}

export function useAway() {
  const hidden = useSyncExternalStore(subscribe, () => document.hidden);
  const [before, setBefore] = useState<Seen>();

  const { data } = useQuery({
    ...unreadChatsQueryOptions,
    enabled: hidden,
    refetchInterval: ({ state }) => (state.data?.runs?.length ? 2_000 : 60_000),
    refetchIntervalInBackground: true,
  });

  if (hidden && data && !before) {
    setBefore(seen(data));
  }

  if (!hidden && before) {
    setBefore(undefined);
  }

  return before && data
    ? {
        finished: data.chats.filter(
          (chat) => !before.finished.has(finishedKey(chat))
        ),
        needsYou: data.waiting.filter(({ id }) => !before.waiting.has(id)),
        waiting: data.waiting.length > 0,
      }
    : undefined;
}
