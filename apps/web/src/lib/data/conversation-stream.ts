import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import { applyImmutable } from '@earendil-works/chord/delta';
import {
  type ConversationView,
  type Cursor,
  type EntryRecord,
  type EntryQuery,
  type LiveState,
  type Page,
  type TranscriptItem,
  type TranscriptView,
  ConversationTranscript,
} from '@earendil-works/pi-durable';
import { liveState } from '@lab/protocol/activity';
import { assertNever } from '@lab/protocol/assert';
import type { Plan } from '@lab/protocol/plan';
import type { ChatEvents } from '@lab/protocol/schemas';
import { type QueryClient, useQuery } from '@tanstack/react-query';
import { useCallback, useEffect, useState } from 'react';

import { call, client } from './client';
import {
  conversationSummaryQueryOptions,
  OPENING_FRESH_MS,
} from './conversations';
import { LONGEST_AWAY_MS, followEvents } from './event-source';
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

export type Gap = Extract<TranscriptItem, { kind: 'gap' }>;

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

type Pulse = {
  at: number;
  began: number;
  fresh: boolean;
  open: boolean;
  status?: string;
};

type Run =
  | { began: number; fresh: boolean; kind: 'idle' }
  | {
      began: number;
      fresh: boolean;
      id?: number | string;
      kind: 'running';
      status?: string;
    };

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

class KeptChat {
  plan?: Plan;
  readonly transcript: ConversationTranscript;
  view?: TranscriptView;

  constructor(id: number, agent: number | undefined) {
    this.transcript = new ConversationTranscript((query, limit) =>
      loadEntries(id, agent, query, limit)
    );
  }

  keepPlan(plan: Plan) {
    this.plan = plan;

    return plan;
  }

  keepView(view: TranscriptView) {
    this.view = view;

    return view;
  }

  async loadTo(entryId: number): Promise<TranscriptView | undefined> {
    const missing = this.view && missingAt(this.view.items, entryId);

    if (!missing) {
      return this.view;
    }

    this.keepView(
      missing.kind === 'gap'
        ? await this.transcript.fillGap(missing, BACKGROUND_CONTEXT)
        : await this.transcript.loadEarlier(BACKGROUND_CONTEXT)
    );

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
    kept.keepView(kept.transcript.merge(view));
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
      staleTime: OPENING_FRESH_MS,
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
    began: Date.now(),
    fresh: false,
    open: true,
  }));

  const show = useCallback(
    (next: TranscriptView) => {
      setView(kept.keepView(next));
    },
    [kept]
  );

  useEffect(() => {
    let base: ConversationView | undefined;

    let run: Run = { began: Date.now(), fresh: false, kind: 'idle' };

    const live = () => liveState(base);

    const beat = (fresh: boolean) => {
      const at = Date.now();

      run = nextRun(run, live()?.run, at, fresh);

      setPulse({
        at,
        began: run.began,
        fresh: run.fresh,
        open: true,
        status: run.kind === 'running' ? run.status : undefined,
      });
    };

    return followEvents<ChatEvents>(
      () => eventsUrl(id, agent, kept.transcript.resume?.from),
      {
        json: {
          ops: (ops) => {
            if (base) {
              const before = live();

              base = applyImmutable(base, ops);
              show(kept.transcript.merge(base));

              if (live() !== before) {
                beat(true);
              }
            }
          },
          plan: (next) => {
            setPlan(kept.keepPlan(next));
          },
          value: (value) => {
            base = value;
            show(kept.transcript.merge(value));
            beat(false);
          },
        },
        text: {
          status: (status) => {
            if (run.kind === 'running') {
              run.status = status;
              beat(true);
            }
          },
        },
      },
      () => setPulse((last) => ({ ...last, open: false })),
      LONGEST_AWAY_MS
    );
  }, [agent, id, kept, show]);

  const loadEarlier = useCallback(
    async (commit: (update: () => void) => void) => {
      const next = await kept.transcript.loadEarlier(BACKGROUND_CONTEXT);

      commit(() => show(next));
    },
    [kept, show]
  );

  const fillGap = useCallback(
    async (gap: Gap) => {
      show(await kept.transcript.fillGap(gap, BACKGROUND_CONTEXT));
    },
    [kept, show]
  );

  const loadTo = useCallback(
    async (entryId: number, commit: (update: () => void) => void) => {
      const next = await kept.loadTo(entryId);

      if (next) {
        commit(() => show(next));
      }
    },
    [kept, show]
  );

  return { view, plan, pulse, loadEarlier, loadTo, fillGap };
}
