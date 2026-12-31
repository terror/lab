import {
  type TraceAction,
  type TraceAgent,
  type TraceTurn,
  errorOf,
  outcomeOf,
  spanOf,
} from '@/lib/chat/trace';
import type { Trace } from '@/lib/data/trace';
import { capitalized, plural } from '@/lib/format';
import { duration } from '@/lib/time';
import { runEndingTitles } from '@lab/protocol/alerts';
import { assertNever } from '@lab/protocol/assert';
import {
  type ToolName,
  readApproval,
  readDetails,
} from '@lab/protocol/details';
import { type ModelFailure, failureEnding } from '@lab/protocol/failure';
import { type RunEnding, UNCHANGED_TOOL } from '@lab/protocol/schemas';
import { asksQuestion } from '@lab/protocol/tools';

import { actionTitle, callTitle } from './text';

const LIMIT = 7;

const SLOW_MS = 60_000;

const UNFINISHED = 'Stopped before it finished';

const quiet: ReadonlySet<string> = new Set<ToolName>([
  'plan_update',
  UNCHANGED_TOOL,
]);

const reasons: Record<ModelFailure, string> = {
  busy_provider: 'the provider is busy',
  low_balance: 'not enough credits',
  missing_model: 'the model isn’t available',
  no_answer: 'the model stopped without answering',
  provider_limit: 'a spending limit was reached',
  rejected_key: 'the provider didn’t accept its key',
  small_context: 'the model’s context length is too low',
};

export type Status = Pick<Trace, 'ending' | 'running'>;

export type Note = {
  name?: string;
  red: boolean;
  step?: string;
  text: string;
};

export type Line = {
  key: string;
  lines: readonly Line[];
  note?: Note;
  step?: string;
  title: string;
};

export type Verdict = {
  red?: boolean;
  step?: string;
  text: string;
  trouble?: boolean;
};

type Lane = {
  agent?: TraceAgent;
  key: string;
  reason?: string;
  title: string;
};

type Unit = {
  actions: readonly TraceAction[];
  kind: 'agents' | 'mixed' | 'retry' | 'same';
  lanes: readonly Lane[];
  units: readonly Unit[];
  weight: number;
};

type Work = { length: number; running: boolean };

function errorLine(text: string) {
  const lines = text.trim().split('\n');

  const line =
    lines.find((each) => /^(?:\[error\]|error\b)/i.test(each)) ??
    lines[0] ??
    '';

  return line.replace(/^(?:\[error\]|(?:error|\d{3}):) /i, '');
}

function modelEnding({ model }: TraceAction): RunEnding | undefined {
  const { error, stopReason } = model?.detail ?? {};

  if (stopReason === 'error') {
    return failureEnding<RunEnding>({ detail: error, reason: 'model_error' });
  }

  if (stopReason === 'length') {
    return 'length_limit';
  }

  return stopReason === 'aborted' ? 'aborted' : undefined;
}

function isModelFailure(ending: RunEnding): ending is ModelFailure {
  return Object.hasOwn(reasons, ending);
}

function modelReason(action: TraceAction) {
  const ending = modelEnding(action);

  return ending !== undefined && isModelFailure(ending)
    ? reasons[ending]
    : errorLine(errorOf(action));
}

function laneReason(
  agent: TraceAgent | undefined,
  failure: string | undefined
) {
  const last = agent?.actions.at(-1);

  if (last?.failed && !last.call) {
    return modelReason(last);
  }

  return failure === undefined ? undefined : errorLine(failure);
}

function lanesOf({ agents, call, key, tool }: TraceAction): Lane[] {
  if (call?.name !== 'delegate') {
    return [];
  }

  const subagents = readDetails(call.name, tool?.detail.details)?.subagents;

  if (!subagents) {
    return agents.map((agent) => ({
      agent,
      key: agent.key,
      reason: laneReason(agent, undefined),
      title: agent.title,
    }));
  }

  return subagents.map(({ id, status, summary, title }, index) => {
    const agent = agents.find((each) => each.key === `agent:${id}`);

    return {
      agent,
      key: agent?.key ?? `${key}:${index}`,
      reason: laneReason(
        agent,
        status === 'failed' ? (summary ?? UNFINISHED) : undefined
      ),
      title,
    };
  });
}

function stoppedLanes(lanes: readonly Lane[]) {
  return lanes.filter(({ reason }) => reason !== undefined);
}

function parts(command: unknown) {
  if (typeof command !== 'string') {
    return [];
  }

  const pieces = command.split('&&').map((piece) => piece.trim());

  return pieces.some((piece) => /[;|&\n()`'"]/.test(piece)) ? [] : pieces;
}

function repeats({ call: first }: TraceAction, { call: second }: TraceAction) {
  if (!first || first.name !== second?.name) {
    return false;
  }

  const { command } = first.args;

  return (
    JSON.stringify(first.args) === JSON.stringify(second.args) ||
    (typeof command === 'string' &&
      parts(second.args.command).includes(command.trim()))
  );
}

function retryOf(actions: readonly TraceAction[]) {
  const [first, ...rest] = actions;

  if (!first || outcomeOf(first) !== 'failed') {
    return undefined;
  }

  const worked = rest.findIndex(
    (action) => outcomeOf(action) === 'done' && repeats(first, action)
  );

  const steady = rest
    .slice(0, worked)
    .every(
      (action) =>
        action.call?.name !== 'delegate' &&
        (outcomeOf(action) === 'done' ||
          (outcomeOf(action) === 'failed' && repeats(first, action)))
    );

  return worked === -1 || worked >= LIMIT || !steady
    ? undefined
    : actions.slice(0, worked + 2);
}

function weightOf(actions: readonly TraceAction[], lanes: readonly Lane[]) {
  if (lanes.length > 0) {
    return stoppedLanes(lanes).length > 0 ? 3 : 2;
  }

  return actions.some((action) => outcomeOf(action) !== 'done') ? 1 : 0;
}

function unit(
  kind: Unit['kind'],
  actions: readonly TraceAction[],
  units: readonly Unit[] = []
): Unit {
  const lanes = actions.flatMap(lanesOf);

  return { actions, kind, lanes, units, weight: weightOf(actions, lanes) };
}

function groupOf(action: TraceAction) {
  const outcome = outcomeOf(action);

  return `${action.call?.name}:${outcome === 'failed' ? 'done' : outcome}`;
}

function unitAt(rest: readonly TraceAction[]) {
  const [first] = rest;

  if (first?.call?.name === 'delegate') {
    return unit('agents', [first]);
  }

  const retry = retryOf(rest);

  if (retry) {
    return unit('retry', retry);
  }

  const end = rest.findIndex(
    (action, index) =>
      index > 0 &&
      first !== undefined &&
      (groupOf(action) !== groupOf(first) || retryOf(rest.slice(index)))
  );

  return unit('same', end === -1 ? rest : rest.slice(0, end));
}

function unitsOf(actions: readonly TraceAction[]) {
  const units: Unit[] = [];

  let index = 0;

  while (index < actions.length) {
    const next = unitAt(actions.slice(index));

    units.push(next);

    index += next.actions.length;
  }

  return units;
}

function fit(all: readonly Unit[]) {
  const units = [...all];

  while (units.length > LIMIT) {
    const costs = units.slice(1).map((second, index) => {
      const first = units[index] ?? second;

      return (
        (first.weight + second.weight) * 10_000 +
        first.actions.length +
        second.actions.length
      );
    });

    const at = costs.indexOf(Math.min(...costs));

    const pair = units.slice(at, at + 2);

    units.splice(
      at,
      2,
      unit(
        'mixed',
        pair.flatMap(({ actions }) => actions),
        pair.flatMap((each) => (each.kind === 'mixed' ? each.units : [each]))
      )
    );
  }

  return units;
}

function leading(actions: readonly TraceAction[]) {
  return actions.find((action) => outcomeOf(action) === 'done') ?? actions[0];
}

function titleOf({ actions, kind }: Unit) {
  const more = actions.length - 1;

  if (kind === 'retry') {
    const [first] = actions;

    const tries = actions.filter(
      (action) => first && repeats(first, action)
    ).length;

    const times = Math.max(2, tries);

    return `${first && callTitle(first, 'done')} ${times === 2 ? 'twice' : `${times} times`}`;
  }

  if (kind === 'mixed') {
    const lead =
      actions.find(({ call }) => call?.name === 'delegate') ??
      actions.find(
        (action) =>
          outcomeOf(action) === 'done' &&
          /_(?:create|edit|write)$/.test(action.call?.name ?? '')
      ) ??
      leading(actions);

    return `${lead && actionTitle(lead)} and ${plural(more, 'more step')}`;
  }

  const lead = leading(actions);

  const title = lead ? actionTitle(lead) : '';

  return more > 0 ? `${title} and ${more} more` : title;
}

function stopNote(lanes: readonly Lane[]): Note | undefined {
  const stopped = stoppedLanes(lanes);

  const [lane] = stopped;

  if (!lane) {
    return undefined;
  }

  return stopped.length === 1
    ? {
        name: lane.title,
        red: true,
        step: lane.agent?.actions.at(-1)?.key,
        text: lane.reason ?? '',
      }
    : { red: true, text: `${stopped.length} stopped early` };
}

function failureNote(actions: readonly TraceAction[]): Note | undefined {
  const failed = actions.filter((action) => outcomeOf(action) === 'failed');

  const [first] = failed;

  if (!first) {
    return undefined;
  }

  return {
    red: false,
    step: failed.length === 1 ? first.key : undefined,
    text:
      actions.length === 1
        ? errorLine(errorOf(first))
        : `${failed.length} failed`,
  };
}

function slowNote(
  actions: readonly TraceAction[],
  { length }: Work
): Note | undefined {
  const slow = actions.find(({ call, tool }) => {
    const ran = tool?.detail.durationMs ?? 0;

    return (
      ran > SLOW_MS &&
      ran > length / 2 &&
      !asksQuestion(call?.name ?? '') &&
      !readApproval(tool?.detail.details)
    );
  });

  return (
    slow && {
      red: false,
      step: slow.key,
      text: `Took ${duration(slow.tool?.detail.durationMs ?? 0)}`,
    }
  );
}

function noteOf({ actions, kind, lanes }: Unit, work: Work) {
  const stopped = stopNote(lanes);

  if (stopped) {
    return stopped;
  }

  const unfinished = actions.find((action) => outcomeOf(action) === 'stopped');

  if (unfinished && !work.running) {
    return { red: false, step: unfinished.key, text: UNFINISHED };
  }

  if (kind === 'retry') {
    return {
      red: false,
      step: actions[0]?.key,
      text: 'Failed first, then worked',
    };
  }

  return failureNote(actions) ?? slowNote(actions, work);
}

function stepLine(action: TraceAction, work: Work): Line {
  return {
    key: action.key,
    lines: [],
    note: noteOf(unit('same', [action]), work),
    step: action.key,
    title: actionTitle(action),
  };
}

function told(actions: readonly TraceAction[]) {
  return actions.filter(({ call }) => call && !quiet.has(call.name));
}

function laneLine({ agent, key, reason, title }: Lane, work: Work): Line {
  const actions = told(agent?.actions ?? []);

  const last = agent?.actions.at(-1);

  const end = last && !last.call ? last : undefined;

  const steps =
    actions.length > LIMIT
      ? fit(unitsOf(actions)).map((each) => lineOf(each, work))
      : actions.map((action) => stepLine(action, work));

  const note =
    reason === undefined
      ? failureNote(actions)
      : { red: true, step: last?.key, text: capitalized(reason) };

  return {
    key,
    lines: [
      ...steps,
      ...(end
        ? [
            {
              key: end.key,
              lines: [],
              note: end.failed ? note : undefined,
              step: end.key,
              title: actionTitle(end),
            },
          ]
        : []),
    ],
    note:
      note && actions.length === 1 && !note.red
        ? { ...note, text: '1 failed' }
        : note,
    title,
  };
}

function childrenOf({ actions, kind, lanes, units }: Unit, work: Work) {
  switch (kind) {
    case 'agents':
      return lanes.map((lane) => laneLine(lane, work));
    case 'mixed':
      return units.map((each) => lineOf(each, work));
    case 'retry':
    case 'same':
      return actions.length === 1
        ? []
        : actions.map((action) => stepLine(action, work));
    default:
      return assertNever(kind);
  }
}

function lineOf(each: Unit, work: Work): Line {
  const [first] = each.actions;

  const lines = childrenOf(each, work);

  return {
    key: `${each.kind}:${first?.key}`,
    lines,
    note: noteOf(each, work),
    step: lines.length === 0 ? first?.key : undefined,
    title: titleOf(each),
  };
}

export function storyOf(turn: TraceTurn, { running }: Status) {
  const { end, start } = spanOf(turn.actions, turn.start);

  return fit(unitsOf(told(turn.actions))).map((each) =>
    lineOf(each, { length: end - start, running })
  );
}

function stoppedText(lanes: readonly Lane[]) {
  const stopped = stoppedLanes(lanes).length;

  if (stopped === 0) {
    return undefined;
  }

  return lanes.length === 1
    ? 'Replied, but the subagent stopped early'
    : `Replied, but ${stopped} of ${lanes.length} subagents stopped early`;
}

export function verdictOf(
  turn: TraceTurn,
  { ending, running }: Status
): Verdict {
  const last = turn.actions.at(-1);

  if (running) {
    return { text: 'Still working' };
  }

  const ended = ending ?? (last && modelEnding(last));

  if (ended) {
    return {
      red: ended !== 'aborted' && ended !== 'reset',
      step: last?.failed ? last.key : undefined,
      text: runEndingTitles[ended],
    };
  }

  if (last?.call?.name === UNCHANGED_TOOL) {
    return { text: actionTitle(last) };
  }

  if (!last?.model?.detail.text.trim() || last.call) {
    return { text: 'Ended without a reply' };
  }

  const stopped = stoppedText(turn.actions.flatMap(lanesOf));

  if (stopped) {
    return { text: stopped, trouble: true };
  }

  const { end, start } = spanOf(turn.actions, turn.start);

  return { text: `Replied in ${duration(end - start)}` };
}

export function statusOf(
  turns: readonly TraceTurn[],
  turn: TraceTurn,
  { ending, running }: Status
): Status {
  return turn === turns.at(-1)
    ? { ending, running }
    : { ending: null, running: false };
}

export function openingTurn(turns: readonly TraceTurn[], status: Status) {
  return (
    turns.findLast((turn) => {
      const { red, trouble } = verdictOf(turn, statusOf(turns, turn, status));

      return red === true || trouble === true;
    }) ?? turns.at(-1)
  );
}
