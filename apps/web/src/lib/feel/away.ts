import type { client } from '@/lib/data/client';
import { unreadChatsQueryOptions } from '@/lib/data/conversations';
import { useQuery } from '@tanstack/react-query';
import type { InferResponseType } from 'hono/client';
import { useState, useSyncExternalStore } from 'react';

type Unread = InferResponseType<typeof client.conversations.unread.$get, 200>;

export function finishedKey({ finishedAt, id }: Unread['chats'][number]) {
  return `${id} ${finishedAt}`;
}

export function waitingKey({ ask, id }: Unread['waiting'][number]) {
  return `${id} ${ask?.callId}`;
}

function subscribe(onChange: () => void) {
  document.addEventListener('visibilitychange', onChange);

  return () => document.removeEventListener('visibilitychange', onChange);
}

export function useAway() {
  const hidden = useSyncExternalStore(subscribe, () => document.hidden);
  const [before, setBefore] = useState<Set<string>>();

  const { data } = useQuery({
    ...unreadChatsQueryOptions,
    enabled: hidden,
    refetchInterval: ({ state }) => (state.data?.runs?.length ? 2_000 : 60_000),
    refetchIntervalInBackground: true,
  });

  if (hidden && data && !before) {
    setBefore(
      new Set([...data.chats.map(finishedKey), ...data.waiting.map(waitingKey)])
    );
  }

  if (!hidden && before) {
    setBefore(undefined);
  }

  return before && data
    ? {
        finished: data.chats.filter((chat) => !before.has(finishedKey(chat))),
        needsYou: data.waiting.filter((chat) => !before.has(waitingKey(chat))),
        waiting: data.waiting.length > 0,
      }
    : undefined;
}
