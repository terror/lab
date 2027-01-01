import type {
  Cursor,
  EntryRecord,
  EntryQuery,
  LiveState,
  Page,
  TranscriptItem,
  TranscriptView,
} from '@earendil-works/pi-durable';
import { assertNever } from '@lab/protocol/assert';
import type { Plan } from '@lab/protocol/plan';
import {
  type Gap,
  ChatTranscript,
  chatEvents,
  followChat,
} from '@lab/sdk/chat';
import { type QueryClient, useQuery } from '@tanstack/react-query';
import { useCallback, useEffect, useState } from 'react';

import { call, client } from './client';
import { conversationSummaryQueryOptions } from './conversations';
import { LONGEST_AWAY_MS, overEventSource, whileAwake } from './event-source';
import { readySoon } from './ready';

function entriesRequest(
  id: number,
  agent: number | undefined,
  query: Record<string, string | undefined>
) {
  if (agent === undefined) {
    return client.conversations[':id'].entries.$get({
      param: { id: String(id) },
      query,
    });
  }

  return client.conversations[':id'].subagents[':agentId'].entries.$get({
    param: { agentId: String(agent), id: String(id) },
    query,
  });
}

function eventsUrl(
  id: number,
  agent: number | undefined,
  from: number | undefined
) {
  const query = { from: from?.toString() };

  if (agent === undefined) {
    return client.conversations[':id'].events.$url({
      param: { id: String(id) },
      query,
    });
  }

  return client.conversations[':id'].subagents[':agentId'].events.$url({
    param: { agentId: String(agent), id: String(id) },
    query,
  });
}

async function loadEntries(
  id: number,
  agent: number | undefined,
  { maxEntryId, minEntryId, order }: Omit<EntryQuery, 'conversationId'>,
  limit: number
): Promise<Page<EntryRecord, Cursor>> {
  const { items, next } = await call(
    entriesRequest(id, agent, {
      limit: String(limit),
      maxEntryId: maxEntryId?.toString(),
      minEntryId: minEntryId?.toString(),
      order,
    })
  );

  return { items, next };
}

export function missingAt(items: readonly TranscriptItem[], entryId: number) {
  const oldest = items.find((item) => item.kind === 'entry')?.entry.id ?? 0;

  return items.find((item) => {
    switch (item.kind) {
      case 'earlier':
        return entryId < oldest;
      case 'entry':
        return false;
      case 'gap':
        return item.after < entryId && entryId < item.upTo;
      default:
        return assertNever(item);
    }
  });
}

type Run =
  | { began: number; fresh: boolean; kind: 'idle' }
  | {
      began: number;
      fresh: boolean;
      id?: number | string;
      kind: 'running';
      status?: string;
    };

type Pulse = { at: number; open: boolean; run: Run };

function noRun(): Run {
  return { began: Date.now(), fresh: false, kind: 'idle' };
}

function nextRun(
  run: Run,
  started: LiveState['run'],
  at: number,
  fresh: boolean
): Run {
  if (!started) {
    return run.kind === 'idle' ? run : { began: at, fresh, kind: 'idle' };
  }

  const id = started.inputs?.[0];

  if (
    run.kind === 'idle' ||
    (id !== undefined && run.id !== undefined && id !== run.id)
  ) {
    return { began: at, fresh, id, kind: 'running' };
  }

  return { ...run, id: run.id ?? id };
}

class KeptChat extends ChatTranscript {
  plan?: Plan;

  constructor(id: number, agent: number | undefined) {
    super((query, limit) => loadEntries(id, agent, query, limit));
  }

  keepPlan(plan: Plan) {
    this.plan = plan;

    return plan;
  }

  async loadTo(entryId: number): Promise<TranscriptView | undefined> {
    const missing = this.view && missingAt(this.view.items, entryId);

    if (!missing) {
      return this.view;
    }

    await (missing.kind === 'gap' ? this.fillGap(missing) : this.loadEarlier());

    return this.loadTo(entryId);
  }
}

function keptKey(id: number, agent?: number) {
  return ['transcript', id, agent];
}

function useKept(id: number, agent: number | undefined) {
  return useQuery({
    enabled: false,
    initialData: () => new KeptChat(id, agent),
    queryKey: keptKey(id, agent),
    staleTime: 'static',
  }).data;
}

function keptChat(queryClient: QueryClient, id: number) {
  const kept = queryClient.getQueryData<KeptChat>(keptKey(id));

  if (kept) {
    return kept;
  }

  const created = new KeptChat(id, undefined);

  queryClient.setQueryData(keptKey(id), created);

  return created;
}

async function loadView(id: number, kept: KeptChat, signal: AbortSignal) {
  const shown = kept.view;

  const { plan, view } = await call(
    client.conversations[':id'].view.$get(
      { param: { id: String(id) } },
      { init: { signal } }
    )
  );

  if (kept.view === shown) {
    kept.merge(view);
    kept.plan = plan;
  }

  return true;
}

const WARM_WAIT_MS = 100;

export async function openConversation(
  queryClient: QueryClient,
  id: number,
  entryId?: number
) {
  const kept = keptChat(queryClient, id);

  const open = async () => {
    await queryClient.query({
      queryFn: ({ signal }) => loadView(id, kept, signal),
      queryKey: ['opening', id],
      retry: false,
    });

    if (entryId !== undefined) {
      await kept.loadTo(entryId);
    }
  };

  await readySoon(
    [queryClient.query(conversationSummaryQueryOptions(id)), open()],
    kept.view && WARM_WAIT_MS
  );
}

export function useConversation(id: number, agent?: number) {
  const kept = useKept(id, agent);
  const [view, setView] = useState(kept.view);
  const [plan, setPlan] = useState(kept.plan);
  const [pulse, setPulse] = useState<Pulse>(() => ({
    at: Date.now(),
    open: true,
    run: noRun(),
  }));

  useEffect(() => {
    let run = noRun();

    return whileAwake(
      followChat(
        kept,
        (from) => overEventSource(() => eventsUrl(id, agent, from), chatEvents),
        {
          onDown: () => setPulse((last) => ({ ...last, open: false })),
          onError: (error) => window.reportError(error),
          onLive: (live, fresh) => {
            const at = Date.now();

            run = nextRun(run, live?.run, at, fresh);

            setPulse({ at, open: true, run });
          },
          onPlan: (next) => setPlan(kept.keepPlan(next)),
          onStatus: (status) => {
            if (run.kind === 'running') {
              run = { ...run, status };
              setPulse({ at: Date.now(), open: true, run });
            }
          },
          onView: setView,
        }
      ),
      LONGEST_AWAY_MS
    );
  }, [agent, id, kept]);

  const loadEarlier = useCallback(
    async (commit: (update: () => void) => void) => {
      const next = await kept.loadEarlier();

      commit(() => setView(next));
    },
    [kept]
  );

  const fillGap = useCallback(
    async (gap: Gap) => {
      setView(await kept.fillGap(gap));
    },
    [kept]
  );

  const loadTo = useCallback(
    async (entryId: number, commit: (update: () => void) => void) => {
      const next = await kept.loadTo(entryId);

      if (next) {
        commit(() => setView(next));
      }
    },
    [kept]
  );

  return { view, plan, pulse, loadEarlier, loadTo, fillGap };
}
