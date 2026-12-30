import {
  ApprovalPrompt,
  type Decision,
} from '@/components/asks/approval-prompt';
import { PlanCard, PlanMark, PlanText } from '@/components/shared/plan-card';
import { Bubble, BubbleContent } from '@/components/ui/bubble';
import { Button } from '@/components/ui/button';
import { LiveMark } from '@/components/ui/live-mark';
import {
  RunLine,
  RunLineChevron,
  RunLineToggle,
  RunLineVerb,
} from '@/components/ui/run-line';
import {
  TraceCollapsible,
  TraceCollapsibleContent,
} from '@/components/ui/trace';
import type { PlanStep } from '@lab/protocol/plan';
import { useEffect, useId, useRef, useState } from 'react';

import { RunStep, StepLine, Subagents } from './run-step';
import { type TaskName, tasks } from './tasks';
import type { RunState } from './use-run';

export function poseOf({ asking, work }: Pick<RunState, 'asking' | 'work'>) {
  return work ?? (asking ? 'waiting' : 'done');
}

function verbOf({ asking, at, ending, steps }: RunState) {
  if (asking) {
    return 'Waiting for your approval';
  }

  return steps[at]?.active ?? `Worked for ${ending?.worked}`;
}

const names = Object.keys(tasks) as TaskName[];

function Tasks({
  onStart,
  task,
}: {
  onStart: RunState['start'];
  task: string;
}) {
  return (
    <fieldset className='flex flex-col gap-1'>
      <legend className='mb-2 text-sm font-medium'>Give it a task</legend>
      {names.map((name) => (
        <Button
          key={name}
          aria-pressed={name === task}
          className='h-auto flex-col items-start gap-0 px-3 py-2.5 text-left text-base/6 whitespace-normal aria-pressed:bg-muted md:-mx-3'
          onClick={() => onStart(name)}
          variant='ghost'
        >
          {tasks[name].title}
          <span className='text-sm/5 font-normal text-muted-foreground'>
            {tasks[name].kind}
          </span>
        </Button>
      ))}
    </fieldset>
  );
}

function PlanRow({ step }: { step: PlanStep }) {
  const id = useId();

  return (
    <li className='flex min-h-8 items-center gap-2.5 py-1.5 text-sm'>
      <PlanMark id={id} status={step.status} />
      <PlanText {...step} id={id} />
    </li>
  );
}

function RunSteps({ run }: { run: RunState }) {
  const { ask, asking, at, before, ending, steps } = run;

  const [open, setOpen] = useState(true);

  return (
    <TraceCollapsible onOpenChange={setOpen} open={open}>
      <RunLine mark={<LiveMark className='size-3.5' state={poseOf(run)} />}>
        <RunLineToggle>
          <RunLineVerb className='block' live={run.work !== undefined}>
            {verbOf(run)}
          </RunLineVerb>
        </RunLineToggle>
        <RunLineChevron open={open} />
      </RunLine>
      <TraceCollapsibleContent className='flex flex-col gap-1'>
        {steps
          .slice(0, before.length)
          .map(
            (step, index) =>
              index <= at && (
                <RunStep key={index} running={index === at} step={step} />
              )
          )}
        {(asking || ending) && (
          <StepLine
            running={asking}
            title={ending ? ending.asked : ask.active}
          />
        )}
        {steps.slice(before.length).map((step, index) => {
          const place = before.length + index;

          return (
            place <= at && (
              <RunStep key={place} running={place === at} step={step} />
            )
          );
        })}
      </TraceCollapsibleContent>
    </TraceCollapsible>
  );
}

export function RunPanel({ run }: { run: RunState }) {
  const { answer, ask, asking, at, before, decision, ending, task } = run;

  const pane = useRef<HTMLDivElement>(null);
  const said = useRef<HTMLDivElement>(null);

  const finished = ending !== undefined && run.work === undefined;

  useEffect(() => {
    if (finished && pane.current?.contains(document.activeElement)) {
      said.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [finished]);

  function decide(choice: Decision) {
    pane.current?.focus({ preventScroll: true });
    answer(choice);
  }

  return (
    <div className='flex flex-col gap-8 bench:flex-row bench:gap-14'>
      <div className='flex shrink-0 flex-col gap-6 bench:w-80'>
        <Tasks onStart={run.start} task={task} />
        <PlanCard steps={run.plan}>
          <ol className='flex flex-col'>
            {run.plan.map((step) => (
              <PlanRow key={step.text} step={step} />
            ))}
          </ol>
        </PlanCard>
        <p className='text-sm text-pretty text-muted-foreground'>
          This is an example, sped up. {run.note}
        </p>
      </div>
      <section
        ref={pane}
        aria-label='Example run'
        className='flex min-w-0 flex-1 flex-col gap-4 rounded-card bench:min-h-152'
        tabIndex={-1}
      >
        <Bubble align='end'>
          <BubbleContent className='text-base/6'>{run.request}</BubbleContent>
        </Bubble>
        <div key={task} className='flex flex-col gap-3'>
          <RunSteps run={run} />
          {before.map(
            ({ subagents }, index) =>
              subagents &&
              index <= at && (
                <Subagents
                  key={index}
                  list={subagents}
                  reported={run.reported(index)}
                />
              )
          )}
          {(asking || ending) && (
            <ApprovalPrompt
              active={asking}
              approval={ask}
              decision={decision}
              locked={!asking}
              onAnswer={decide}
            />
          )}
        </div>
        <div
          ref={said}
          aria-live='polite'
          className='flex max-w-160 flex-col gap-3 text-base/6.5 text-pretty'
        >
          {finished &&
            ending.answer.map((text) => (
              <p key={text} className='motion-safe:animate-word-in'>
                {text}
              </p>
            ))}
          {finished && ending.sources && (
            <p className='flex flex-wrap gap-x-4 text-sm text-muted-foreground'>
              {ending.sources.map(({ href, label }) => (
                <a
                  key={href}
                  className='underline underline-offset-3 hover:text-foreground'
                  href={href}
                  rel='noreferrer'
                  target='_blank'
                >
                  {label}
                </a>
              ))}
            </p>
          )}
        </div>
      </section>
    </div>
  );
}
