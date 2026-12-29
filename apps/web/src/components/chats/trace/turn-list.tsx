import { toolRenderer } from '@/components/tools';
import { Button } from '@/components/ui/button';
import { Dot } from '@/components/ui/dot';
import { IconButton } from '@/components/ui/icon-button';
import {
  type TraceAction,
  type TraceAgent,
  type TraceTurn,
  costOf,
  everyAction,
  foldRuns,
  runKey,
  segmentsOf,
  spanOf,
} from '@/lib/chat/trace';
import { formatSpend, plural } from '@/lib/format';
import { duration } from '@/lib/time';
import { cn } from '@/lib/utils';
import {
  ChevronRight,
  CircleX,
  Copy,
  FileText,
  MessageSquare,
} from 'lucide-react';
import { type ReactNode, useEffect, useRef } from 'react';

import { copyWith } from './copy';
import { actionNote, actionTitle, took, turnText, turnTitle } from './text';

type Span = { end: number; start: number };

export type ListState = {
  found: ReadonlySet<string> | undefined;
  onSelect: (key: string) => void;
  onToggle: (key: string) => void;
  open: ReadonlySet<string>;
  selected: string | undefined;
};

const rowClass =
  'h-auto w-full scroll-mt-16 items-start justify-start gap-2 rounded-menu px-3 py-1.5 text-left font-normal whitespace-normal focus-ring-inset active:not-aria-[haspopup]:translate-y-0 pointer-coarse:min-h-11';

const barTones = { model: 'bg-foreground/90', tool: 'bg-foreground/50' };

function isShown({ found }: ListState, key: string) {
  return !found || found.has(key);
}

function isOpen({ found, open }: ListState, key: string) {
  return found ? true : open.has(key);
}

function Bar({
  actions,
  clock,
}: {
  actions: readonly TraceAction[];
  clock: Span;
}) {
  const length = Math.max(1, clock.end - clock.start);

  return (
    <span
      aria-hidden='true'
      className='relative mt-1.5 h-2 w-28 shrink-0 overflow-hidden rounded-xs bg-muted-foreground/10 max-lg:hidden'
    >
      {actions.flatMap((action) =>
        segmentsOf(action).map(({ end, kind, start }) => (
          <span
            className={cn('absolute inset-y-0 min-w-0.5', barTones[kind])}
            key={`${action.key}:${kind}`}
            style={{
              left: `${((start - clock.start) / length) * 100}%`,
              width: `${((end - start) / length) * 100}%`,
            }}
          />
        ))
      )}
    </span>
  );
}

function Figures({
  className,
  cost,
  missed = false,
  time,
}: {
  className?: string;
  cost: string;
  missed?: boolean;
  time: string;
}) {
  return (
    <span
      className={cn(
        'flex shrink-0 flex-col items-end text-xs/5 text-muted-foreground tabular-nums lg:flex-row',
        className
      )}
    >
      <span className='text-right lg:w-12'>{time}</span>
      <span
        className={cn(
          'text-right lg:w-16',
          missed && 'text-status-attention-ink'
        )}
      >
        {cost}
      </span>
    </span>
  );
}

function Text({
  children,
  failed = false,
  flag,
  note,
}: {
  children: ReactNode;
  failed?: boolean;
  flag?: ReactNode;
  note: string;
}) {
  return (
    <span className='min-w-0 flex-1'>
      <span className='flex items-baseline gap-1.5'>
        <span className='truncate'>{children}</span>
        {flag}
      </span>
      {note && (
        <span
          className={cn(
            'block truncate text-xs',
            failed ? 'text-destructive' : 'text-muted-foreground'
          )}
        >
          {note}
        </span>
      )}
    </span>
  );
}

function Marker({ failed }: { failed: boolean }) {
  return (
    <span className='flex h-5 w-2 shrink-0 items-center'>
      {failed && <Dot tone='failed' />}
    </span>
  );
}

function Chevron({ open }: { open: boolean }) {
  return (
    <ChevronRight
      aria-hidden='true'
      className={cn(
        'mt-0.5 text-muted-foreground transition-transform',
        open && 'rotate-90'
      )}
    />
  );
}

function CacheMiss() {
  return (
    <span className='shrink-0 text-xs text-status-attention-ink'>
      cache miss
    </span>
  );
}

function ActionIcon({
  action: { call, failed, model },
}: {
  action: TraceAction;
}) {
  const className = 'mt-0.5 text-muted-foreground';

  if (call) {
    const Icon = toolRenderer(call.name).icon;

    return <Icon aria-hidden='true' className={className} />;
  }

  if (!model) {
    return <FileText aria-hidden='true' className={className} />;
  }

  return failed ? (
    <CircleX aria-hidden='true' className={className} />
  ) : (
    <MessageSquare aria-hidden='true' className={className} />
  );
}

function ActionRow({
  action,
  clock,
  list,
}: {
  action: TraceAction;
  clock: Span;
  list: ListState;
}) {
  const { end, failed, key, leads, missed, model, start } = action;

  const ref = useRef<HTMLButtonElement>(null);

  const selected = list.selected === key;

  useEffect(() => {
    if (selected) {
      ref.current?.scrollIntoView({ block: 'nearest' });
    }
  }, [selected]);

  return (
    <Button
      aria-pressed={selected}
      className={cn(rowClass, selected && 'bg-muted')}
      onClick={() => list.onSelect(key)}
      ref={ref}
      variant='ghost'
    >
      <Marker failed={failed} />
      <ActionIcon action={action} />
      <Text
        failed={failed}
        flag={missed && <CacheMiss />}
        note={actionNote(action)}
      >
        {actionTitle(action)}
      </Text>
      <Bar actions={[action]} clock={clock} />
      <Figures
        cost={leads && model ? formatSpend(model.detail.cost) : ''}
        missed={missed}
        time={end > start ? took(end - start) : ''}
      />
    </Button>
  );
}

function agentFlag(actions: readonly TraceAction[]) {
  const all = everyAction(actions);

  const failed = all.filter((action) => action.failed).length;

  if (actions.at(-1)?.stopped) {
    return <span className='shrink-0 text-xs text-destructive'>stopped</span>;
  }

  if (failed > 0) {
    return (
      <span className='shrink-0 text-xs text-destructive'>
        {plural(failed, 'failed step')}
      </span>
    );
  }

  return all.some(({ missed }) => missed) ? <CacheMiss /> : undefined;
}

function AgentRows({
  agent: { actions, key, steps, title },
  clock,
  list,
}: {
  agent: TraceAgent;
  clock: Span;
  list: ListState;
}) {
  const open = isOpen(list, key);

  const last = actions.at(-1);

  const span = spanOf(actions);

  return (
    <div className='pl-5'>
      <Button
        aria-expanded={open}
        className={cn(rowClass, 'aria-expanded:bg-transparent')}
        onClick={() => list.onToggle(key)}
        variant='ghost'
      >
        <Marker failed={actions.some(({ failed }) => failed)} />
        <Chevron open={open} />
        <Text
          failed={last?.stopped}
          flag={agentFlag(actions)}
          note={open || !last ? '' : actionNote(last)}
        >
          <span className='font-medium'>{title}</span>
        </Text>
        <Bar actions={actions} clock={clock} />
        <Figures
          cost={formatSpend(costOf(steps))}
          time={took(span.end - span.start)}
        />
      </Button>
      {open && (
        <div className='pl-5'>
          <Lane actions={actions} clock={clock} list={list} />
        </div>
      )}
    </div>
  );
}

function RunRows({
  clock,
  first,
  list,
  run,
}: {
  clock: Span;
  first: TraceAction;
  list: ListState;
  run: readonly TraceAction[];
}) {
  const key = runKey(run);

  const open = isOpen(list, key);

  const span = spanOf(run);

  return (
    <>
      <Button
        aria-expanded={open}
        className={cn(rowClass, 'aria-expanded:bg-transparent')}
        onClick={() => list.onToggle(key)}
        variant='ghost'
      >
        <Marker failed={false} />
        <Chevron open={open} />
        <Text note={open ? '' : actionNote(first)}>
          {actionTitle(first)} and {run.length - 1} more
        </Text>
        <Bar actions={run} clock={clock} />
        <Figures
          cost={first.model ? formatSpend(first.model.detail.cost) : ''}
          time={took(span.end - span.start)}
        />
      </Button>
      {open && (
        <div className='pl-5'>
          {run
            .filter((action) => isShown(list, action.key))
            .map((action) => (
              <ActionRow
                action={action}
                clock={clock}
                key={action.key}
                list={list}
              />
            ))}
        </div>
      )}
    </>
  );
}

function Lane({
  actions,
  clock,
  list,
}: {
  actions: readonly TraceAction[];
  clock: Span;
  list: ListState;
}) {
  return foldRuns(actions).map((run) => {
    const [action] = run;

    if (!action || !run.some(({ key }) => isShown(list, key))) {
      return undefined;
    }

    if (run.length > 1) {
      return (
        <RunRows
          clock={clock}
          first={action}
          key={runKey(run)}
          list={list}
          run={run}
        />
      );
    }

    return (
      <div key={action.key}>
        <ActionRow action={action} clock={clock} list={list} />
        {action.agents
          .filter(({ key }) => isShown(list, key))
          .map((agent) => (
            <AgentRows
              agent={agent}
              clock={clock}
              key={agent.key}
              list={list}
            />
          ))}
      </div>
    );
  });
}

function turnNote(turn: TraceTurn, open: boolean) {
  const all = everyAction(turn.actions);

  const last = turn.actions.at(-1);

  const failed = all.filter((action) => action.failed).length;

  const missed = all.filter((action) => action.missed).length;

  const counts = [
    ...(turn.message?.facts ?? []),
    plural(turn.steps.length, 'step'),
    !open && failed > 0 && `${failed} failed`,
    !open &&
      missed > 0 &&
      `${missed} cache ${missed === 1 ? 'miss' : 'misses'}`,
  ]
    .filter(Boolean)
    .join(', ');

  return open || !last ? counts : `${counts}. ${actionNote(last)}`;
}

function Turn({ list, turn }: { list: ListState; turn: TraceTurn }) {
  const open = isOpen(list, turn.key);

  const clock = spanOf(turn.actions, turn.start);

  const failed = everyAction(turn.actions).some((action) => action.failed);

  const time = took(clock.end - clock.start);

  return (
    <section>
      <div className='sticky top-0 z-10 flex items-start gap-2 bg-popover py-1 pr-3'>
        <Button
          aria-expanded={open}
          className={cn(
            rowClass,
            'w-auto min-w-0 flex-1 pr-0 aria-expanded:bg-transparent'
          )}
          onClick={() => list.onToggle(turn.key)}
          variant='ghost'
        >
          <Marker failed={failed && !open} />
          <Chevron open={open} />
          <Text note={turnNote(turn, open)}>
            <span className='font-semibold'>{turnTitle(turn)}</span>
          </Text>
        </Button>
        {open && (
          <IconButton
            className='mt-1'
            label='Copy turn'
            onClick={() => copyWith('Turn copied.', turnText(turn))}
            size='icon-sm'
          >
            <Copy aria-hidden='true' className='size-3.5' />
          </IconButton>
        )}
        <span className='flex w-28 shrink-0 justify-between pt-1.5 text-xs/5 text-muted-foreground tabular-nums max-lg:hidden'>
          {open && (
            <>
              <span>0s</span>
              <span>{time}</span>
            </>
          )}
        </span>
        <Figures
          className='pt-1.5 font-medium text-foreground'
          cost={formatSpend(costOf(turn.steps))}
          time={time}
        />
      </div>
      {open && <Lane actions={turn.actions} clock={clock} list={list} />}
    </section>
  );
}

function Gap({ after, turn }: { after: TraceTurn; turn: TraceTurn }) {
  const wait = turn.start - spanOf(after.actions, after.start).end;

  if (wait < 1_000) {
    return undefined;
  }

  const yours = turn.message?.facts.length === 0;

  return (
    <div className='flex items-center gap-3 px-3 pt-2.5 pb-1 text-xs text-muted-foreground before:h-px before:flex-1 before:bg-border after:h-px after:flex-1 after:bg-border'>
      {yours ? 'You replied ' : ''}
      {duration(wait)} later
    </div>
  );
}

function Legend() {
  return (
    <div className='flex h-7 shrink-0 items-center gap-2 border-b pr-6 pl-13 text-xs text-muted-foreground max-lg:hidden'>
      <span className='flex-1'>Step</span>
      <span className='flex w-28 gap-3'>
        {(['model', 'tool'] as const).map((kind) => (
          <span className='flex items-center gap-1 capitalize' key={kind}>
            <span
              aria-hidden='true'
              className={cn('size-2 rounded-xs', barTones[kind])}
            />
            {kind}
          </span>
        ))}
      </span>
      <span className='flex text-right'>
        <span className='w-12'>Time</span>
        <span className='w-16'>Cost</span>
      </span>
    </div>
  );
}

export function TurnList({
  list,
  turns,
}: {
  list: ListState;
  turns: readonly TraceTurn[];
}) {
  const shown = turns.filter(({ key }) => isShown(list, key));

  return (
    <>
      <Legend />
      <div className='min-h-0 flex-1 overflow-y-auto px-3 pb-6'>
        {shown.length === 0 && (
          <p className='px-3 py-6 text-muted-foreground'>
            No step mentions that.
          </p>
        )}
        {shown.map((turn, index) => {
          const after = list.found ? undefined : shown[index - 1];

          return (
            <div key={turn.key}>
              {after && <Gap after={after} turn={turn} />}
              <Turn list={list} turn={turn} />
            </div>
          );
        })}
      </div>
    </>
  );
}
