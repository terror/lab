import type { Decision } from '@/components/asks/approval-prompt';
import { useMoment } from '@/lib/feel/moment';
import type { PlanStep } from '@lab/protocol/plan';
import { useEffect, useState } from 'react';

import { type Step, type TaskName, tasks } from './tasks';

type Run = {
  at: number;
  decision?: Decision;
  reports: number;
  task: TaskName;
};

function planStatus(index: number, at: number): PlanStep['status'] {
  if (index < at) {
    return 'done';
  }

  return index === at ? 'active' : 'pending';
}

function next(run: Run, { subagents = [] }: Step): Run {
  return run.reports + 1 < subagents.length
    ? { ...run, reports: run.reports + 1 }
    : { ...run, at: run.at + 1, reports: 0 };
}

export function useRun() {
  const plays = useMoment('landing.run').on;

  const [run, setRun] = useState<Run>({
    at: tasks.backup.before.length,
    reports: 0,
    task: 'backup',
  });

  const { decision, task } = run;
  const { ask, before, ...rest } = tasks[task];

  const ending = decision && rest[decision];

  const steps = [...before, ...(ending?.steps ?? [])];
  const at = plays ? run.at : steps.length;
  const current = steps[at];
  const working = current !== undefined;

  useEffect(() => {
    if (!plays || !current) {
      return undefined;
    }

    const timer = window.setTimeout(
      () => setRun(next(run, current)),
      current.ms
    );

    return () => window.clearTimeout(timer);
  }, [current, plays, run]);

  const plan = ending?.plan ?? rest.plan;
  const finished = plan.length - (ending?.left ?? 0);
  const reached = current?.plan ?? (ending ? finished : ask.plan);

  return {
    answer: (choice: Decision) => setRun({ ...run, decision: choice }),
    ask,
    asking: !working && !ending,
    before,
    decision,
    ending,
    note: rest.note,
    plan: plan.map((text, index): PlanStep => ({
      status:
        ending && !working && index >= finished
          ? 'pending'
          : planStatus(index, reached),
      text,
    })),
    reported: (index: number) => (index < at ? Infinity : run.reports),
    request: rest.request,
    start: (name: TaskName) => setRun({ at: 0, reports: 0, task: name }),
    steps,
    at,
    task,
    work: current?.work,
  };
}

export type RunState = ReturnType<typeof useRun>;
