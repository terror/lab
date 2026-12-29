import { stepTitle } from '@/components/tools';
import {
  type TraceAction,
  type TraceAgent,
  type TraceTurn,
  errorOf,
  isNudge,
  placeOf,
} from '@/lib/chat/trace';
import type { TraceStep } from '@/lib/data/trace';
import { duration } from '@/lib/time';
import { assertNever } from '@lab/protocol/assert';

const NOTE = 200;

const count = new Intl.NumberFormat('en-US');

const clock = new Intl.DateTimeFormat('en-US', {
  hour: 'numeric',
  minute: '2-digit',
  second: '2-digit',
});

export function counted(value: number, noun: string) {
  return `${count.format(value)} ${noun}${value === 1 ? '' : 's'}`;
}

export function took(milliseconds: number) {
  if (milliseconds < 1_000) {
    return `${Math.round(milliseconds)}ms`;
  }

  return milliseconds < 60_000
    ? `${(milliseconds / 1_000).toFixed(1)}s`
    : duration(milliseconds);
}

function callStatus({ failed, tool }: TraceAction) {
  if (!tool) {
    return 'stopped';
  }

  return failed ? 'failed' : 'done';
}

export function actionTitle(action: TraceAction) {
  const { call, failed, model, repeated, step, tool } = action;

  if (call) {
    return stepTitle(
      call.name,
      {
        active: false,
        args: call.args,
        callId: call.id,
        details: tool?.detail.details,
        history: [],
        output: tool?.text ?? '',
      },
      callStatus(action)
    );
  }

  if (model) {
    const done = model.agent ? 'Reported back' : 'Replied';

    return failed ? 'No reply' : done;
  }

  switch (step.detail.kind) {
    case 'message':
      return isNudge(step) ? 'Asked to finish answering' : 'Got its task';
    case 'system':
      return repeated ? 'System prompt changed' : 'System prompt';
    case 'marker':
    case 'model':
    case 'tool':
      return step.title;
    default:
      return assertNever(step.detail);
  }
}

export function actionNote(action: TraceAction) {
  const { failed, leads, model, step } = action;

  if (failed) {
    return errorOf(action).slice(0, NOTE);
  }

  if (step.detail.kind === 'system') {
    return counted(step.text.length, 'character');
  }

  if (!model) {
    return step.text.slice(0, NOTE);
  }

  const { calls, text, thinking } = model.detail;

  const note = calls.length > 0 ? thinking || text : text;

  return leads ? note.slice(0, NOTE) : '';
}

export function actionWhen({ model, start, step }: TraceAction) {
  const ids =
    model && model !== step
      ? `Steps ${model.id} and ${step.id}`
      : `Step ${step.id}`;

  return `${ids} · ${clock.format(start)}`;
}

export function turnTitle({ message }: TraceTurn) {
  return message ? message.text || 'No text' : 'Before the first message';
}

export function argumentText(value: unknown) {
  return typeof value === 'string' ? value : JSON.stringify(value, null, 2);
}

function actionText(action: TraceAction) {
  const { call, failed, leads, model, step, tool } = action;

  const outcome = failed
    ? `Error: ${errorOf(action)}`
    : `Result: ${tool?.text}`;

  return [
    `## ${actionTitle(action)} (${actionWhen(action)})`,
    leads && model?.detail.thinking && `Thought: ${model.detail.thinking}`,
    leads && model?.detail.text,
    call && `${call.name} ${argumentText(call.args)}`,
    (failed || (call && tool)) && outcome,
    !failed && !model && step.text,
  ]
    .filter(Boolean)
    .join('\n\n');
}

function agentText({ actions, title }: TraceAgent): string {
  return [`# Subagent: ${title}`, laneText(actions)].join('\n\n');
}

function laneText(actions: readonly TraceAction[]): string {
  return actions
    .flatMap((action) => [
      actionText(action),
      ...action.agents.map(agentText),
      ...(action.agents.length > 0 ? ['# Back to Lab'] : []),
    ])
    .join('\n\n');
}

export function turnText(turn: TraceTurn) {
  return [`# ${turnTitle(turn)}`, laneText(turn.actions)]
    .filter(Boolean)
    .join('\n\n');
}

export function traceText(id: number, turns: readonly TraceTurn[]) {
  return [`Trace of chat ${id}`, ...turns.map(turnText)].join('\n\n');
}

function taskOf(steps: readonly TraceStep[]) {
  return steps.find(({ detail }) => detail.kind === 'message')?.text;
}

export function stepText(turns: readonly TraceTurn[], action: TraceAction) {
  const place = placeOf(turns, action.key);

  if (!place) {
    return actionText(action);
  }

  const { agents, lane, turn } = place;

  const said =
    turns[turns.indexOf(turn) - 1]?.actions.at(-1)?.model?.detail.text;

  const before = lane[lane.indexOf(action) - 1];

  return [
    said && `Lab said before: ${said}`,
    `Request: ${turnTitle(turn)}`,
    ...agents.map(
      ({ steps, title }) => `Subagent: ${title}\nTask: ${taskOf(steps)}`
    ),
    before && actionText(before),
    actionText(action),
  ]
    .filter(Boolean)
    .join('\n\n');
}

export function searchTrace(turns: readonly TraceTurn[], query: string) {
  const wanted = query.trim().toLowerCase();

  if (!wanted) {
    return undefined;
  }

  const found = new Set<string>();

  const visit = (
    actions: readonly TraceAction[],
    above: readonly string[],
    about: string
  ) => {
    for (const action of actions) {
      const text = [about, actionText(action), action.missed && 'cache miss']
        .join('\n')
        .toLowerCase();

      if (text.includes(wanted)) {
        for (const key of [...above, action.key]) {
          found.add(key);
        }
      }

      for (const agent of action.agents) {
        visit(
          agent.actions,
          [...above, action.key, agent.key],
          `${about}\n${agent.title}`
        );
      }
    }
  };

  for (const turn of turns) {
    if (turnTitle(turn).toLowerCase().includes(wanted)) {
      found.add(turn.key);
    }

    visit(turn.actions, [turn.key], turnTitle(turn));
  }

  return found;
}
