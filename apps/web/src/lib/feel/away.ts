import { backgroundChatsQueryOptions } from '@/lib/data/conversations';
import { finishedKey, saidKey, waitingKey } from '@lab/protocol/alerts';
import { useQuery } from '@tanstack/react-query';
import { useState, useSyncExternalStore } from 'react';

function subscribe(onChange: () => void) {
  document.addEventListener('visibilitychange', onChange);

  return () => document.removeEventListener('visibilitychange', onChange);
}

export function useAway() {
  const hidden = useSyncExternalStore(subscribe, () => document.hidden);
  const [before, setBefore] = useState<Set<string>>();

  const { data } = useQuery({
    ...backgroundChatsQueryOptions,
    enabled: hidden,
  });

  if (hidden && data && !before) {
    setBefore(
      new Set([
        ...data.chats.map(finishedKey),
        ...data.messages.map(saidKey),
        ...data.waiting.map(waitingKey),
      ])
    );
  }

  if (!hidden && before) {
    setBefore(undefined);
  }

  return before && data
    ? {
        finished: data.chats.filter((chat) => !before.has(finishedKey(chat))),
        messages: data.messages.filter((chat) => !before.has(saidKey(chat))),
        needsYou: data.waiting.filter((chat) => !before.has(waitingKey(chat))),
        waiting: data.waiting.length > 0,
      }
    : undefined;
}
