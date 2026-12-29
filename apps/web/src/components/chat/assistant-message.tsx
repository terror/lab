import { Answering } from '@/components/chat/answering';
import { MessageActions, type Retry } from '@/components/chat/message-actions';
import { Plan } from '@/components/chat/plan';
import { Run, RunHead } from '@/components/chat/run';
import { type Backoff, callsOf } from '@/components/chat/run-facts';
import { ToolCards } from '@/components/chat/tool-steps';
import type { Asker } from '@/components/chat/voices';
import { Markdown } from '@/components/markdown/markdown';
import { LiveMark } from '@/components/ui/live-mark';
import { Message, MessageContent } from '@/components/ui/message';
import { StatusIcon } from '@/components/ui/status-icon';
import { TraceIcon } from '@/components/ui/trace';
import { Choose } from '@/lib/chat/choose';
import type { Call, Part } from '@/lib/chat/parts';
import type { Clock } from '@/lib/chat/presence';
import type { Round, Span } from '@/lib/chat/rows';
import { runEnding } from '@/lib/chat/run-failure';
import { steps } from '@/lib/chat/spans';
import type { Progress, Results } from '@/lib/chat/tool-results';
import type { ModelChoice } from '@/lib/data/models';
import { useAdmin } from '@/lib/data/profile';
import { useMoment } from '@/lib/feel/moment';
import { fade, spring } from '@/lib/feel/motion';
import { cn } from '@/lib/utils';
import { assertNever } from '@lab/protocol/assert';
import { withoutCards } from '@lab/protocol/cards';
import type { PlanStep } from '@lab/protocol/plan';
import type { RunEnding } from '@lab/protocol/schemas';
import { m } from 'motion/react';
import { type ReactNode, use, useContext, useState } from 'react';

type Segment =
  | { calls: Call[]; key: string; kind: 'tools' }
  | { index: number; key: string; kind: 'text'; text: string };

function segments(parts: readonly Part[]) {
  return parts.reduce<Segment[]>((grouped, part, index) => {
    const last = grouped.at(-1);

    switch (part.type) {
      case 'text':
        return part.text
          ? [
              ...grouped,
              { index, key: `text-${index}`, kind: 'text', text: part.text },
            ]
          : grouped;
      case 'thinking':
        return grouped;
      case 'toolCall':
        if (last?.kind === 'tools') {
          return [
            ...grouped.slice(0, -1),
            { ...last, calls: [...last.calls, part] },
          ];
        }

        return [...grouped, { calls: [part], key: part.id, kind: 'tools' }];
      default:
        return assertNever(part);
    }
  }, []);
}

function AddCredits() {
  const admin = useAdmin();

  if (!admin) {
    return null;
  }

  return (
    <>
      {' · '}
      <a
        className='font-medium whitespace-nowrap text-foreground underline-offset-4 hover:underline'
        href='https://openrouter.ai/settings/credits'
        rel='noreferrer'
        target='_blank'
      >
        Add OpenRouter credits
      </a>
    </>
  );
}

export function RunFailure({
  finished = 0,
  mark = 'broken',
  provider,
  reason,
  wrote = false,
}: {
  finished?: number;
  mark?: 'broken' | 'error' | 'recover';
  provider: string | undefined;
  reason: RunEnding;
  wrote?: boolean;
}) {
  const slipped = useMoment('run.failure');

  const stopped = reason === 'aborted';

  const { kept, title } = runEnding(reason, { steps: finished, wrote });

  return (
    <div
      className='flex min-w-0 items-start gap-2 text-sm text-muted-foreground'
      role='alert'
    >
      <TraceIcon className={cn('h-5', !stopped && 'text-destructive')}>
        {stopped || !slipped.on ? (
          <StatusIcon status={stopped ? 'stopped' : 'failed'} />
        ) : (
          <LiveMark className='size-3.5' state={mark} />
        )}
      </TraceIcon>
      <p className='min-w-0 wrap-break-word'>
        <span className={cn(!stopped && 'text-destructive')}>{title}</span>
        {kept && ` · ${kept}`}
        {reason === 'low_balance' && provider === 'openrouter' && (
          <AddCredits />
        )}
      </p>
    </div>
  );
}

export function replyText(parts: readonly Part[]) {
  return withoutCards(
    parts
      .slice(parts.findLastIndex(({ type }) => type === 'toolCall') + 1)
      .flatMap((part) => (part.type === 'text' && part.text ? [part.text] : []))
      .join('\n\n')
  );
}

function Segments({
  parts,
  progress,
  results,
  segments: list,
  streaming,
  working,
}: {
  parts: readonly Part[];
  progress: Progress;
  results: Results;
  segments: readonly Segment[];
  streaming: boolean;
  working: boolean;
}) {
  return list.map((segment) => {
    switch (segment.kind) {
      case 'text':
        return (
          <div
            key={segment.key}
            className='contents'
            data-part={segment.index}
            data-quotable
          >
            <Markdown
              streaming={streaming && segment.index === parts.length - 1}
            >
              {segment.text}
            </Markdown>
          </div>
        );
      case 'tools':
        return segment.calls.map((call) => (
          <ToolCards
            key={call.id}
            call={call}
            progress={progress.get(call.id)}
            result={results.get(call.id)}
            working={working}
          />
        ));
      default:
        return assertNever(segment);
    }
  });
}

export type ShownPlan = { editable: boolean; steps: readonly PlanStep[] };

const noRounds: readonly Round[] = [];

function Arrival({
  anchor,
  children,
  late,
}: {
  anchor: boolean;
  children: ReactNode;
  late: boolean;
}) {
  const register = useContext(RunHead);
  const [glide] = useState(late);
  const [settled, setSettled] = useState(!late);

  return (
    <m.div
      animate={{ height: 'auto', opacity: 1 }}
      className={cn('-mb-3', !settled && 'overflow-hidden')}
      initial={glide ? { height: 0, opacity: 0 } : false}
      onAnimationComplete={() => setSettled(true)}
      transition={{ ...fade.base, height: spring.glide }}
    >
      <div className='pb-3' ref={anchor ? register : undefined}>
        {children}
      </div>
    </m.div>
  );
}

export function AssistantMessage({
  activity,
  asker,
  backoff,
  clock,
  entryId,
  failure,
  hop,
  latest = false,
  model,
  onFork,
  onQuote,
  onRetry,
  onSide,
  parts,
  plan,
  progress,
  results,
  retrying = false,
  rounds = noRounds,
  sides,
  slip = false,
  span,
  streaming,
  versions,
  working = false,
}: {
  activity?: string;
  asker?: Asker;
  backoff?: Backoff;
  clock?: Clock;
  entryId?: number;
  failure?: RunEnding;
  hop?: 'done' | 'proud';
  latest?: boolean;
  model?: ModelChoice;
  onFork?: () => void;
  onQuote?: (text: string) => void;
  onRetry?: Retry;
  onSide?: (text: string) => void;
  parts: readonly Part[];
  plan?: ShownPlan;
  progress: Progress;
  results: Results;
  retrying?: boolean;
  rounds?: readonly Round[];
  sides?: ReactNode;
  slip?: boolean;
  span?: Span;
  streaming: boolean;
  versions?: ReactNode;
  working?: boolean;
}) {
  const choose = use(Choose);

  const [mended, setMended] = useState(false);

  if (retrying && !mended) {
    setMended(true);
  }

  const text = replyText(parts);

  const answer = !streaming && (text.length > 0 || failure !== undefined);

  const all = segments(parts);

  const split = all.findLastIndex(({ kind }) => kind === 'tools') + 1;

  const ledger = steps(parts, rounds, results);

  const calls = callsOf(ledger);

  const wrote = all.some(({ kind }) => kind === 'text');

  const shown = split > 0 || (working && !wrote);

  const [hidden, setHidden] = useState(!shown);

  if (!shown && !hidden) {
    setHidden(true);
  }

  const shared = { parts, progress, results, streaming, working };

  const broken = slip && !mended ? 'error' : 'broken';

  return (
    <Message>
      <MessageContent className='gap-3 text-base'>
        {asker && <Answering asker={asker} />}
        {shown && (
          <Arrival anchor={latest || working} late={hidden}>
            <Run
              activity={activity}
              clock={clock}
              failed={failure !== undefined}
              hop={hop}
              latest={latest}
              progress={progress}
              results={results}
              retry={backoff}
              span={span}
              steps={ledger}
              working={working}
              writing={streaming && parts.at(-1)?.type === 'text'}
            />
          </Arrival>
        )}
        <Segments segments={all.slice(0, split)} {...shared} />
        {plan && <Plan {...plan} />}
        <Choose value={latest ? choose : undefined}>
          <Segments segments={all.slice(split)} {...shared} />
        </Choose>
        {failure && (
          <RunFailure
            finished={
              calls.filter(({ id }) => results.get(id)?.status === 'done')
                .length
            }
            mark={retrying ? 'recover' : broken}
            provider={model?.provider}
            reason={failure}
            wrote={text.length > 0}
          />
        )}
        {answer && (
          <MessageActions
            entryId={entryId}
            latest={latest}
            model={model}
            onFork={failure === undefined ? onFork : undefined}
            onQuote={onQuote}
            onRetry={onRetry}
            onSide={failure === undefined ? onSide : undefined}
            failed={failure !== undefined && failure !== 'aborted'}
            text={text}
            versions={versions}
          />
        )}
        {sides}
      </MessageContent>
    </Message>
  );
}
