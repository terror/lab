import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import { applyImmutable } from '@earendil-works/chord/delta';
import {
  type ConversationView,
  ConversationTranscript,
  type TranscriptView,
} from '@earendil-works/pi-durable';
import { chatActivity, inboxState, liveState } from '@lab/protocol/activity';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useIsFocused, useIsPreview } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { pendingAsk } from './asks';
import { chatKeys, markRead } from './chats';
import { call, client } from './client';
import { type Listeners, followEvents } from './event-stream';
import { onReturn, useActive } from './foreground';
import { currentServer, setServer } from './server';
import { type Gap, liveRows, savedRows } from './transcript';

class KeptChat {
  readonly transcript: ConversationTranscript;
  view?: TranscriptView;

  constructor(id: number) {
    this.transcript = new ConversationTranscript(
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

  keepView(view: TranscriptView) {
    this.view = view;

    return view;
  }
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
    initialData: () => new KeptChat(id),
    queryKey: ['transcript', id],
    staleTime: 'static',
  });

  const [view, setView] = useState(kept.view);
  const [link, setLink] = useState<Link>('opening');
  const [status, setStatus] = useState<string>();
  const connect = useRef<() => void>(undefined);

  const show = useCallback(
    (next: TranscriptView) => {
      setView(kept.keepView(next));
    },
    [kept]
  );

  const reconnect = useCallback(() => {
    setLink('opening');
    connect.current?.();
  }, []);

  useEffect(() => onReturn(reconnect), [reconnect]);

  useEffect(() => {
    let base: ConversationView | undefined;

    const listeners: Listeners = {
      ops: (ops) => {
        if (base) {
          base = applyImmutable(base, ops);
          show(kept.transcript.merge(base));

          if (!liveState(base)?.run) {
            setStatus(undefined);
          }
        }
      },
      status: (next) => {
        if (liveState(base)?.run) {
          setStatus(next);
        }
      },
      value: (value) => {
        base = value;
        show(kept.transcript.merge(value));
        setLink('open');
        setStatus(undefined);
      },
    };

    const open = () =>
      followEvents(
        (signal) =>
          fetch(eventsUrl(id, kept.transcript.resume?.from), { signal }),
        listeners,
        {
          onDown: () => setLink('down'),
          onRefused: (code) => {
            if (code === 401) {
              setServer(undefined);
            } else {
              setLink('refused');
            }
          },
        }
      );

    let stop = open();

    connect.current = () => {
      stop();
      stop = open();
    };

    return () => stop();
  }, [id, kept, show]);

  return { kept, link, reconnect, show, status, view };
}

export function useChat(id: number) {
  const queryClient = useQueryClient();

  const { kept, link, reconnect, show, status, view } = useLiveView(id);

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
    mutationFn: async () =>
      show(await kept.transcript.loadEarlier(BACKGROUND_CONTEXT)),
  });

  const fillGap = useMutation({
    mutationFn: async (gap: Gap) =>
      show(await kept.transcript.fillGap(gap, BACKGROUND_CONTEXT)),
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
