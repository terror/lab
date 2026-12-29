import { Button } from '@/components/ui/button';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible';
import { IconButton } from '@/components/ui/icon-button';
import {
  type ModelStep,
  type TraceAction,
  type TraceTurn,
  contextOf,
  errorOf,
  everyAction,
} from '@/lib/chat/trace';
import type { TraceStep } from '@/lib/data/trace';
import { formatSpend } from '@/lib/format';
import { cn } from '@/lib/utils';
import { assertNever } from '@lab/protocol/assert';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Copy,
} from 'lucide-react';
import type { ReactNode } from 'react';

import { copyWith } from './copy';
import {
  actionTitle,
  actionWhen,
  argumentText,
  counted,
  stepText,
  took,
} from './text';

function Section({
  aside,
  children,
  title,
}: {
  aside?: string;
  children: ReactNode;
  title: string;
}) {
  return (
    <section className='flex flex-col gap-1.5'>
      <div className='flex items-baseline gap-2 text-xs'>
        <h3 className='flex-1 font-semibold'>{title}</h3>
        <span className='text-muted-foreground tabular-nums'>{aside}</span>
      </div>
      {children}
    </section>
  );
}

function Code({
  children,
  failed = false,
}: {
  children: string;
  failed?: boolean;
}) {
  return (
    <pre
      className={cn(
        'max-h-96 overflow-y-auto rounded-card bg-muted px-3 py-2.5 font-mono text-xs/relaxed wrap-anywhere whitespace-pre-wrap',
        failed && 'text-destructive'
      )}
    >
      {children}
    </pre>
  );
}

function Prose({ children }: { children: string }) {
  return <p className='wrap-anywhere whitespace-pre-wrap'>{children}</p>;
}

function Failed({ action }: { action: TraceAction }) {
  const who = action.step.agent ? 'The subagent' : 'Lab';

  return (
    <Section
      aside={`${who} ${action.stopped ? 'stopped here' : 'carried on'}`}
      title='What went wrong'
    >
      <Code failed>{errorOf(action)}</Code>
    </Section>
  );
}

type Context = ReturnType<typeof contextOf>;

function missText({ fresh, next, previous }: Context, model: ModelStep) {
  const cached = previous
    ? previous.detail.cacheRead + previous.detail.cacheWrite
    : 0;

  const read = model.detail.cacheRead;

  const changed = fresh.some(({ detail }) => detail.kind === 'system');

  return [
    `Cache miss. The last call had ${counted(cached, 'token')} in the cache and this one read ${read === 0 ? 'none' : counted(read, 'token')} of them.`,
    changed && 'The system prompt changed just before.',
    next &&
      !next.failed &&
      `The next call read ${counted(next.detail.cacheRead, 'token')} from the cache and cost ${formatSpend(next.detail.cost)}.`,
  ]
    .filter(Boolean)
    .join(' ');
}

function itemTitle(step: TraceStep, action: TraceAction | undefined) {
  switch (step.detail.kind) {
    case 'message':
      return step.agent ? 'Task' : 'Message';
    case 'model':
      return 'Reply';
    case 'marker':
    case 'system':
    case 'tool':
      return action ? actionTitle(action) : step.title;
    default:
      return assertNever(step.detail);
  }
}

function ContextItem({
  action,
  earlier = false,
  step,
}: {
  action: TraceAction | undefined;
  earlier?: boolean;
  step: TraceStep;
}) {
  const text = [action?.call && argumentText(action.call.args), step.text]
    .filter(Boolean)
    .join('\n\n');

  return (
    <Collapsible className='group/item'>
      <CollapsibleTrigger className='flex min-h-8 w-full items-center gap-2 px-3 text-left text-xs focus-ring-inset transition-colors hover:bg-muted pointer-coarse:min-h-11'>
        <ChevronRight
          aria-hidden='true'
          className='size-3.5 shrink-0 text-muted-foreground transition-transform group-data-[state=open]/item:rotate-90'
        />
        <span className={cn('truncate', earlier && 'text-muted-foreground')}>
          {itemTitle(step, action)}
        </span>
        <span className='min-w-0 flex-1 truncate text-muted-foreground'>
          {step.text.slice(0, 200)}
        </span>
        <span className='shrink-0 text-muted-foreground tabular-nums'>
          {counted(step.text.length, 'character')}
        </span>
      </CollapsibleTrigger>
      <CollapsibleContent className='px-3 pb-3'>
        <Code>{text}</Code>
      </CollapsibleContent>
    </Collapsible>
  );
}

function Read({
  actions,
  context: { earlier, fresh },
  model,
}: {
  actions: readonly TraceAction[];
  context: Context;
  model: ModelStep;
}) {
  const { cacheRead, cacheWrite, input } = model.detail;

  const actionOf = (step: TraceStep) =>
    actions.find((action) => action.step === step);

  if (earlier.length + fresh.length === 0) {
    return undefined;
  }

  return (
    <Section
      aside={
        model.detail.error
          ? undefined
          : `${counted(cacheRead, 'token')} cached, ${(cacheWrite + input).toLocaleString('en-US')} new`
      }
      title={model.detail.error ? 'Sent' : 'Read'}
    >
      <div className='divide-y overflow-hidden rounded-card border'>
        {earlier.length > 0 && (
          <Collapsible className='group/earlier'>
            <CollapsibleTrigger className='flex min-h-8 w-full items-center gap-2 px-3 text-left text-xs text-muted-foreground focus-ring-inset transition-colors hover:bg-muted pointer-coarse:min-h-11'>
              <ChevronRight
                aria-hidden='true'
                className='size-3.5 transition-transform group-data-[state=open]/earlier:rotate-90'
              />
              {counted(earlier.length, 'earlier step')}
            </CollapsibleTrigger>
            <CollapsibleContent className='divide-y border-t'>
              {earlier.map((step) => (
                <ContextItem
                  action={actionOf(step)}
                  earlier
                  key={step.id}
                  step={step}
                />
              ))}
            </CollapsibleContent>
          </Collapsible>
        )}
        {fresh.map((step) => (
          <ContextItem action={actionOf(step)} key={step.id} step={step} />
        ))}
      </div>
    </Section>
  );
}

function Ran({ action }: { action: TraceAction }) {
  const { call, failed, tool } = action;

  if (!call) {
    return undefined;
  }

  const entries = Object.entries(call.args);

  return (
    <>
      <Section
        aside={
          tool?.detail.durationMs ? took(tool.detail.durationMs) : undefined
        }
        title={`Ran ${call.name}`}
      >
        {entries.map(([name, value]) => (
          <div className='flex flex-col gap-1' key={name}>
            {entries.length > 1 && (
              <span className='text-xs text-muted-foreground'>{name}</span>
            )}
            <Code>{argumentText(value)}</Code>
          </div>
        ))}
      </Section>
      {!failed && (
        <Section
          aside={tool && counted(tool.text.length, 'character')}
          title='Got back'
        >
          <Code>{tool ? tool.text || 'No output' : 'Nothing yet'}</Code>
        </Section>
      )}
    </>
  );
}

function Facts({
  action: { leads, missed, model, tool },
  actions,
}: {
  action: TraceAction;
  actions: readonly TraceAction[];
}) {
  if (!model) {
    return undefined;
  }

  const { detail } = model;

  const lead = actions.find((action) => action.leads && action.model === model);

  const facts = [
    ['Thinking', detail.thinkingLevel ?? 'Not set'],
    ['Model took', took(detail.durationMs)],
    ['Tool took', tool ? took(tool.detail.durationMs ?? 0) : 'No tool'],
    ['Read from cache', detail.cacheRead.toLocaleString('en-US')],
    ['Written to cache', detail.cacheWrite.toLocaleString('en-US')],
    ['Tokens out', detail.output.toLocaleString('en-US')],
    [
      'Cost',
      leads ? formatSpend(detail.cost) : `Shared with step ${lead?.step.id}`,
    ],
  ] as const;

  return (
    <dl className='grid grid-cols-2 gap-x-6 border-t pt-3 text-xs/6 tabular-nums'>
      <div className='col-span-2 flex justify-between gap-2'>
        <dt className='text-muted-foreground'>Model</dt>
        <dd className='truncate'>{detail.model}</dd>
      </div>
      {facts.map(([name, value]) => (
        <div className='flex justify-between gap-2' key={name}>
          <dt className='truncate text-muted-foreground'>{name}</dt>
          <dd
            className={cn(
              'shrink-0',
              name === 'Cost' && missed && 'text-status-attention-ink'
            )}
          >
            {value}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function PaneHeader({
  action,
  actions,
  onBack,
  onSelect,
  turns,
}: {
  action: TraceAction;
  actions: readonly TraceAction[];
  onBack?: () => void;
  onSelect: (key: string) => void;
  turns: readonly TraceTurn[];
}) {
  const index = actions.indexOf(action);

  const previous = actions[index - 1];

  const next = actions[index + 1];

  return (
    <div className='flex items-start gap-1'>
      {onBack && (
        <IconButton label='Back to all steps' onClick={onBack} size='icon-sm'>
          <ChevronLeft aria-hidden='true' />
        </IconButton>
      )}
      <div className='min-w-0 flex-1 pr-2'>
        <h2 className='line-clamp-2 font-semibold wrap-anywhere'>
          {actionTitle(action)}
        </h2>
        <p className='text-xs text-muted-foreground'>
          {actionWhen(action)} · {action.step.agent?.title ?? 'Lab'}
        </p>
      </div>
      <Button
        onClick={() => copyWith('Step copied.', stepText(turns, action))}
        size='sm'
        variant='outline'
      >
        <Copy aria-hidden='true' />
        <span className='max-lg:sr-only'>Copy step</span>
      </Button>
      <IconButton
        disabled={!previous}
        label='Previous step'
        onClick={() => previous && onSelect(previous.key)}
        size='icon-sm'
      >
        <ChevronUp aria-hidden='true' />
      </IconButton>
      <IconButton
        disabled={!next}
        label='Next step'
        onClick={() => next && onSelect(next.key)}
        size='icon-sm'
      >
        <ChevronDown aria-hidden='true' />
      </IconButton>
    </div>
  );
}

export function StepPane({
  action,
  onBack,
  onSelect,
  shown,
  steps,
  turns,
}: {
  action: TraceAction;
  onBack?: () => void;
  onSelect: (key: string) => void;
  shown: readonly TraceTurn[];
  steps: readonly TraceStep[];
  turns: readonly TraceTurn[];
}) {
  const { model, step } = action;

  const actions = turns.flatMap((turn) => everyAction(turn.actions));

  const context = model && contextOf(steps, model);

  const done = step.agent ? 'Reported back' : 'Replied';

  return (
    <div className='flex min-w-0 flex-1 flex-col gap-5 overflow-y-auto p-5'>
      <PaneHeader
        action={action}
        actions={shown.flatMap((turn) => everyAction(turn.actions))}
        onBack={onBack}
        onSelect={onSelect}
        turns={turns}
      />
      {action.failed && <Failed action={action} />}
      {action.missed && model && context && (
        <p className='text-xs/relaxed text-status-attention-ink'>
          {missText(context, model)}
        </p>
      )}
      {model && context && (
        <Read actions={actions} context={context} model={model} />
      )}
      {model?.detail.thinking && (
        <Section title='Thought'>
          <Prose>{model.detail.thinking}</Prose>
        </Section>
      )}
      {model?.detail.text && (
        <Section title={action.call ? 'Said' : done}>
          <Prose>{model.detail.text}</Prose>
        </Section>
      )}
      <Ran action={action} />
      {!model && !action.failed && (
        <Section
          aside={counted(step.text.length, 'character')}
          title={step.detail.kind === 'message' ? 'Task' : 'Text'}
        >
          <Code>{step.text || 'No text'}</Code>
        </Section>
      )}
      <Facts action={action} actions={actions} />
    </div>
  );
}
