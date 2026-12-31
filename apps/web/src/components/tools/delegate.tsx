import { Markdown } from '@/components/markdown/markdown';
import { SubagentCard, SubagentLine } from '@/components/shared/subagent-card';
import { Button } from '@/components/ui/button';
import {
  TraceCollapsible,
  TraceCollapsibleContent,
  TraceCollapsibleTrigger,
} from '@/components/ui/trace';
import type { ToolDetails } from '@lab/protocol/details';
import { PanelRight, Split } from 'lucide-react';
import { createContext, useContext, useEffect, useState } from 'react';

import { field, text } from './format';
import type { ToolRenderers, TypedView } from './types';

export type Subagent = ToolDetails<'delegate'>['subagents'][number];

export const OpenSubagent = createContext<
  { open: (id: number) => void; shown: number | undefined } | undefined
>(undefined);

export function laneState(status: Subagent['status'], active: boolean) {
  return !active && status === 'running' ? 'stopped' : status;
}

function subagents({ args, details }: TypedView<'delegate'>): Subagent[] {
  const tasks: unknown[] = Array.isArray(args.tasks) ? args.tasks : [];

  return (
    details?.subagents ??
    tasks.map((task) => ({
      status: 'running',
      title: text(field(task, 'title')) ?? '',
    }))
  );
}

function tally(list: readonly Subagent[], status: Subagent['status']) {
  return list.filter((subagent) => subagent.status === status).length;
}

function failures(list: readonly Subagent[]) {
  const failed = tally(list, 'failed');

  return failed > 0 ? ` · ${failed} failed` : '';
}

const FOLD_DELAY_MS = 700;

function Row({
  active,
  index,
  subagent: { id, status, summary, title },
}: {
  active: boolean;
  index: number;
  subagent: Subagent;
}) {
  const opener = useContext(OpenSubagent);

  const state = laneState(status, active);

  const heading = <SubagentLine index={index} state={state} title={title} />;

  const reason = state === 'failed' && summary && (
    <p className='pb-1.5 pl-6 text-sm wrap-break-word text-destructive'>
      {summary}
    </p>
  );

  if (opener && id !== undefined) {
    return (
      <>
        <Button
          aria-current={opener.shown === id || undefined}
          className='group/lane -mx-2 h-auto min-w-0 justify-start gap-2 px-2 font-normal aria-current:bg-muted'
          onClick={() => opener.open(id)}
          variant='ghost'
        >
          {heading}
          <PanelRight
            aria-hidden='true'
            className='ml-auto size-4 text-muted-foreground opacity-0 transition-opacity group-hover/lane:opacity-100 group-aria-current/lane:opacity-100'
          />
        </Button>
        {reason}
      </>
    );
  }

  if (!summary) {
    return heading;
  }

  if (state === 'failed') {
    return (
      <>
        {heading}
        {reason}
      </>
    );
  }

  return (
    <TraceCollapsible>
      <TraceCollapsibleTrigger>{heading}</TraceCollapsibleTrigger>
      <TraceCollapsibleContent className='text-foreground/80'>
        <Markdown streaming={false}>{summary}</Markdown>
      </TraceCollapsibleContent>
    </TraceCollapsible>
  );
}

function Subagents(view: TypedView<'delegate'>) {
  const list = subagents(view);

  const complete =
    list.length > 0 && list.every(({ status }) => status === 'done');

  const [folded] = useState(complete);

  const [open, setOpen] = useState(!complete);

  useEffect(() => {
    if (!complete || folded) {
      return undefined;
    }

    const timer = setTimeout(() => setOpen(false), FOLD_DELAY_MS);

    return () => clearTimeout(timer);
  }, [complete, folded]);

  if (list.length === 0) {
    return undefined;
  }

  return (
    <SubagentCard
      done={tally(list, 'done')}
      note={failures(list)}
      onOpenChange={setOpen}
      open={open}
      total={list.length}
    >
      {list.map((subagent, index) => (
        <li key={index} className='flex min-w-0 flex-col'>
          <Row active={view.active} index={index} subagent={subagent} />
        </li>
      ))}
    </SubagentCard>
  );
}

export const delegateRenderers = {
  delegate: {
    icon: Split,
    inline: (view) => <Subagents {...view} />,
    title: ({ active }) => (active ? 'Delegating work' : 'Delegated work'),
    work: 'thinking',
  },
} satisfies Partial<ToolRenderers>;
