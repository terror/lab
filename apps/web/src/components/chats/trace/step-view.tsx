import { Button } from '@/components/ui/button';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible';
import {
  type ModelStep,
  type TraceAction,
  type TraceTurn,
  contextOf,
  errorOf,
  everyAction,
  placeOf,
} from '@/lib/chat/trace';
import type { TraceStep } from '@/lib/data/trace';
import { formatSpend } from '@/lib/format';
import { cn } from '@/lib/utils';
import { assertNever } from '@lab/protocol/assert';
import { ChevronRight } from 'lucide-react';
import type { ReactNode } from 'react';

import { actionTitle, actionWhen, argumentText, counted, took } from './text';

function Section({ children, title }: { children: ReactNode; title: string }) {
  return (
    <section className='flex flex-col gap-1.5'>
      <h3 className='text-xs text-muted-foreground first-letter:uppercase'>
        {title}
      </h3>
      {children}
    </section>
  );
}

function Fold({ children, title }: { children: ReactNode; title: string }) {
  return (
    <Collapsible className='group/fold'>
      <CollapsibleTrigger className='-mx-2 flex min-h-8 items-center gap-1 rounded-control px-2 text-xs text-muted-foreground focus-ring-inset transition-colors hover:bg-muted pointer-coarse:min-h-11'>
        {title}
        <ChevronRight
          aria-hidden='true'
          className='size-3.5 transition-transform group-data-[state=open]/fold:rotate-90'
        />
      </CollapsibleTrigger>
      <CollapsibleContent className='pt-2'>{children}</CollapsibleContent>
    </Collapsible>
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
}: {
  actions: readonly TraceAction[];
  context: Context;
}) {
  const actionOf = (step: TraceStep) =>
    actions.find((action) => action.step === step);

  return (
    <Fold title='What the model saw'>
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
    </Fold>
  );
}

function number(value: number) {
  return value.toLocaleString('en-US');
}

function modelFacts(
  { leads, model }: TraceAction,
  actions: readonly TraceAction[]
) {
  if (!model) {
    return [];
  }

  const { detail } = model;

  const lead = actions.find((action) => action.leads && action.model === model);

  return [
    ['Model', detail.model],
    ['Thinking', detail.thinkingLevel ?? 'Not set'],
    ['Model took', took(detail.durationMs)],
    ['Stopped with', detail.stopReason],
    ['Read from cache', number(detail.cacheRead)],
    ['Written to cache', number(detail.cacheWrite)],
    ['Other tokens in', number(detail.input)],
    ['Tokens out', number(detail.output)],
    [
      'Cost',
      leads ? formatSpend(detail.cost) : `Shared with step ${lead?.step.id}`,
    ],
  ] as const;
}

function toolFacts({ call, tool }: TraceAction) {
  if (!call) {
    return [];
  }

  return [
    ['Tool', call.name],
    ['Tool took', took(tool?.detail.durationMs ?? 0)],
    ['Result', counted(tool?.text.length ?? 0, 'character')],
  ] as const;
}

function Facts({
  action,
  actions,
  context,
}: {
  action: TraceAction;
  actions: readonly TraceAction[];
  context: Context | undefined;
}) {
  const { missed, model, step } = action;

  const facts = [
    ['When', actionWhen(action)],
    ['By', step.agent?.title ?? 'Lab'],
    ...toolFacts(action),
    ...modelFacts(action, actions),
  ] as const;

  return (
    <Fold title={model ? 'Time, tokens and cost' : 'Details'}>
      {missed && model && context && (
        <p className='pb-2 text-xs/relaxed'>{missText(context, model)}</p>
      )}
      <dl className='text-xs/6 tabular-nums'>
        {facts.map(([name, value]) => (
          <div className='flex justify-between gap-6' key={name}>
            <dt className='shrink-0 text-muted-foreground'>{name}</dt>
            <dd className='truncate'>{value}</dd>
          </div>
        ))}
      </dl>
    </Fold>
  );
}

function Ran({ action: { call, failed, tool } }: { action: TraceAction }) {
  if (!call) {
    return undefined;
  }

  return (
    <>
      {Object.entries(call.args).map(([name, value]) => (
        <Section key={name} title={name}>
          <Code>{argumentText(value)}</Code>
        </Section>
      ))}
      {!failed && (
        <Section title='Result'>
          <Code>{tool ? tool.text || 'No output' : 'Nothing yet'}</Code>
        </Section>
      )}
    </>
  );
}

export function StepView({
  action,
  onStep,
  steps,
  turns,
}: {
  action: TraceAction;
  onStep: (key: string) => void;
  steps: readonly TraceStep[];
  turns: readonly TraceTurn[];
}) {
  const { call, failed, key, model, step } = action;

  const actions = turns.flatMap((turn) => everyAction(turn.actions));

  const context = model && contextOf(steps, model);

  const lane = placeOf(turns, key)?.lane ?? [];

  const before = failed && !call ? lane[lane.indexOf(action) - 1] : undefined;

  return (
    <div className='flex min-w-0 flex-col gap-5 px-3'>
      <h2 className='line-clamp-2 text-lg/relaxed font-medium wrap-anywhere'>
        {actionTitle(action)}
      </h2>
      {failed && (
        <Section title='Error'>
          <Code failed>{errorOf(action)}</Code>
        </Section>
      )}
      {model?.detail.text && (
        <Section title={call ? 'Said' : 'Reply'}>
          <Prose>{model.detail.text}</Prose>
        </Section>
      )}
      <Ran action={action} />
      {model?.detail.thinking && (
        <Section title='Thinking'>
          <Prose>{model.detail.thinking}</Prose>
        </Section>
      )}
      {!model && !failed && <Code>{step.text || 'No text'}</Code>}
      {before && (
        <Section title='Just before this'>
          <Button
            className='-mx-2.5 justify-start font-normal pointer-coarse:min-h-11'
            onClick={() => onStep(before.key)}
            variant='ghost'
          >
            <span className='min-w-0 flex-1 truncate text-left'>
              {actionTitle(before)}
            </span>
            <ChevronRight
              aria-hidden='true'
              className='text-muted-foreground'
            />
          </Button>
        </Section>
      )}
      <div className='flex flex-col items-start *:w-full'>
        {context && context.earlier.length + context.fresh.length > 0 && (
          <Read actions={actions} context={context} />
        )}
        <Facts action={action} actions={actions} context={context} />
      </div>
    </div>
  );
}
