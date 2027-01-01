import { chatActivity, inboxState, liveState } from '@lab/protocol/activity';
import { type Gap, ChatTranscript, followChat } from '@lab/sdk/chat';
import { overFetch } from '@lab/sdk/stream';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useIsFocused, useIsPreview } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { pendingAsk } from './asks';
import { chatKeys, markRead } from './chats';
import { call, client } from './client';
import { onReturn, useActive } from './foreground';
import { currentServer, setServer } from './server';
import { liveRows, savedRows } from './transcript';

function keptChat(id: number) {
  return new ChatTranscript(
    async ({ maxEntryId, minEntryId, order }, limit) => {
      const { items, next } = await call(
        client().conversations[':id'].entries.$get({
          param: { id: String(id) },
          query: {
            limit: String(limit),
            maxEntryId: maxEntryId?.toString(),
            minEntryId: minEntryId?.toString(),
            order,
          },
        })
      );

      return { items, next };
    }
  );
}

function eventsUrl(id: number, from: number | undefined) {
  const url = new URL(`/api/conversations/${id}/events`, currentServer());

  if (from !== undefined) {
    url.searchParams.set('from', String(from));
  }

  return url.href;
}

type Link = 'down' | 'open' | 'opening' | 'refused';

function useLiveView(id: number) {
  const { data: kept } = useQuery({
    enabled: false,
    initialData: () => keptChat(id),
    queryKey: ['transcript', id],
    staleTime: 'static',
  });

  const [view, setView] = useState(kept.view);
  const [link, setLink] = useState<Link>('opening');
  const [status, setStatus] = useState<string>();
  const connect = useRef<() => void>(undefined);

  const reconnect = useCallback(() => {
    setLink('opening');
    connect.current?.();
  }, []);

  useEffect(() => onReturn(reconnect), [reconnect]);

  useEffect(() => {
    const follower = followChat(
      kept,
      (from) => overFetch((signal) => fetch(eventsUrl(id, from), { signal })),
      {
        onDown: () => setLink('down'),
        onLive: (live, fresh) => {
          if (!fresh) {
            setLink('open');
          }

          if (!fresh || !live?.run) {
            setStatus(undefined);
          }
        },
        onRefused: (code) => {
          if (code === 401) {
            setServer(undefined);
          } else {
            setLink('refused');
          }
        },
        onStatus: setStatus,
        onView: setView,
      }
    );

    connect.current = follower.reconnect;

    return follower.stop;
  }, [id, kept]);

  return { kept, link, reconnect, setView, status, view };
}

export function useChat(id: number) {
  const queryClient = useQueryClient();

  const { kept, link, reconnect, setView, status, view } = useLiveView(id);

  const items = view?.items;

  const live = liveState(view);

  const inbox = inboxState(view);

  const activity = chatActivity(live, inbox);

  const running = activity === 'asking' || activity === 'running';

  const saved = useMemo(() => savedRows(items ?? []), [items]);

  const rows = useMemo(
    () => liveRows(saved, live, inbox, items ?? []),
    [inbox, items, live, saved]
  );

  const ask = useMemo(() => pendingAsk(live), [live]);

  const loadEarlier = useMutation({
    mutationFn: async () => setView(await kept.loadEarlier()),
  });

  const fillGap = useMutation({
    mutationFn: async (gap: Gap) => setView(await kept.fillGap(gap)),
  });

  const { mutate: read } = useMutation({
    mutationFn: (_newest: string | undefined) => markRead(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: chatKeys.list }),
  });

  const active = useActive();

  // Peeking at a chat also loads its screen, ready to be opened.
  const focused = useIsFocused();
  const peeking = useIsPreview();

  const settled = active && focused && !peeking && link === 'open' && !running;

  const newest = rows.at(-1)?.key;

  useEffect(() => {
    if (settled) {
      read(newest);
    }
  }, [newest, read, settled]);

  return {
    activity,
    ask,
    fillGap,
    link,
    loadEarlier,
    reconnect,
    ready: view !== undefined,
    rows,
    running,
    status,
  };
}
