import { toolRenderer } from '@/components/tools';
import { plain } from '@/lib/chat/plain';
import type { Trace } from '@/lib/data/trace';
import { capitalized, plural, withinSentence } from '@/lib/format';
import { duration } from '@/lib/time';
import { runEndingTitles } from '@lab/protocol/alerts';
import { assertNever } from '@lab/protocol/assert';
import { readApproval, readDetails } from '@lab/protocol/details';
import { type ModelFailure, failureEnding } from '@lab/protocol/failure';
import { type RunEnding, UNCHANGED_TOOL } from '@lab/protocol/schemas';
import { asksQuestion } from '@lab/protocol/tools';

import { actionTitle, callTitle } from './text';
import {
  type TraceAction,
  type TraceAgent,
  type TraceTurn,
  errorOf,
  outcomeOf,
  spanOf,
} from './turns';

const LIMIT = 7;

const SLOW_MS = 10_000;

const SLOW_SHARE = 0.1;

const SHORTEST_TRACK = 0.1;

const UNFINISHED = 'Stopped before it finished';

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

export type Mark = 'broken' | 'done' | 'failed' | 'live' | 'reply' | 'several';

export type Line = {
  detour?: boolean;
  key: string;
  lines: readonly Line[];
  mark: Mark;
  note?: string;
  step?: string;
  time?: string;
  title: string;
  track?: number;
};

export type Verdict = {
  red?: boolean;
  text: string;
  time?: string;
  trouble?: boolean;
};

type Lane = {
  agent?: TraceAgent;
  done: boolean;
  key: string;
  reason?: string;
  summary?: string;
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
    lines.find((each) => /^(?:\[error\]|\w*error\b)/i.test(each)) ??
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
    return agents.map((agent) => {
      const last = agent.actions.at(-1);

      return {
        agent,
        done: last?.model !== undefined && !last.call && !last.failed,
        key: agent.key,
        reason: laneReason(agent, undefined),
        summary: last?.model?.detail.text,
        title: agent.title,
      };
    });
  }

  return subagents.map(({ id, status, summary, title }, index) => {
    const agent = agents.find((each) => each.key === `agent:${id}`);

    return {
      agent,
      done: status === 'done',
      key: agent?.key ?? `${key}:${index}`,
      reason: laneReason(
        agent,
        status === 'failed' ? (summary ?? UNFINISHED) : undefined
      ),
      summary,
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

function titleOf({ actions, kind }: Pick<Unit, 'actions' | 'kind'>) {
  const more = actions.length - 1;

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

function firstLine(text: string) {
  return plain(text).trim().split('\n')[0];
}

function outputOf({ call, tool }: TraceAction) {
  if (call?.name !== 'sandbox_exec') {
    return undefined;
  }

  const [, ...output] = tool?.text.trim().split('\n') ?? [];

  return output.at(-1);
}

function failureOf(action: TraceAction) {
  const reason = errorLine(errorOf(action));

  if (actionTitle(action) !== callTitle(action, 'done')) {
    return reason;
  }

  return /^exit code/i.test(reason)
    ? `Failed with ${withinSentence(reason)}`
    : `Failed, ${reason}`;
}

function timeOf(actions: readonly TraceAction[], { length }: Work) {
  const waited = actions.some(
    ({ call, tool }) =>
      asksQuestion(call?.name ?? '') || readApproval(tool?.detail.details)
  );

  const { end, start } = spanOf(actions);

  const ran = end - start;

  return waited || ran < SLOW_MS || ran < length * SLOW_SHARE
    ? undefined
    : duration(ran);
}

function stepLine(action: TraceAction, work: Work): Line {
  const line = {
    key: action.key,
    lines: [],
    step: action.key,
    time: timeOf([action], work),
    title: actionTitle(action),
  };

  const outcome = outcomeOf(action);

  switch (outcome) {
    case 'declined':
      return { ...line, mark: 'failed' };
    case 'done':
      return { ...line, mark: 'done' };
    case 'failed':
      return { ...line, mark: 'failed', note: failureOf(action) };
    case 'stopped':
      return work.running
        ? { ...line, mark: 'live' }
        : { ...line, mark: 'failed', note: UNFINISHED };
    default:
      return assertNever(outcome);
  }
}

function stoppedNote(lanes: readonly Lane[]) {
  const [lane, ...others] = stoppedLanes(lanes);

  if (!lane) {
    return undefined;
  }

  return others.length === 0
    ? `${lane.title}: ${lane.reason}`
    : `${others.length + 1} stopped early`;
}

function foldedState(
  actions: readonly TraceAction[],
  { running }: Work
): Pick<Line, 'mark' | 'note'> {
  const outcomes = actions.map(outcomeOf);

  if (outcomes.includes('stopped')) {
    return running ? { mark: 'live' } : { mark: 'several', note: UNFINISHED };
  }

  const failed = outcomes.filter((outcome) => outcome === 'failed').length;

  return {
    mark: 'several',
    note: failed > 0 ? `${failed} failed` : undefined,
  };
}

function foldedLine(
  { actions, kind, lanes }: Unit,
  lines: readonly Line[],
  work: Work
): Line {
  const stopped = stoppedNote(lanes);

  return {
    key: `${kind}:${actions[0]?.key}`,
    lines,
    ...(stopped === undefined
      ? foldedState(actions, work)
      : { mark: 'broken', note: stopped }),
    time: timeOf(actions, work),
    title: titleOf({ actions, kind }),
  };
}

function told(actions: readonly TraceAction[]) {
  return actions.filter(({ call }) => call && !toolRenderer(call.name).quiet);
}

function endLine(action: TraceAction, work: Work): Line {
  return {
    key: action.key,
    lines: [],
    mark: action.failed ? 'broken' : 'done',
    step: action.key,
    time: timeOf([action], work),
    title: actionTitle(action),
  };
}

function laneState(
  { agent, done, reason, summary }: Lane,
  { running }: Work
): Pick<Line, 'mark' | 'note'> {
  if (reason !== undefined) {
    return { mark: 'broken', note: capitalized(reason) };
  }

  if (done) {
    return { mark: 'done', note: firstLine(summary ?? '') };
  }

  if (!running) {
    return { mark: 'failed', note: UNFINISHED };
  }

  const last = agent?.actions.at(-1);

  return {
    mark: 'live',
    note:
      last?.call && outcomeOf(last) === 'stopped'
        ? actionTitle(last)
        : 'Thinking',
  };
}

function laneLength({ agent }: Lane) {
  if (!agent || agent.actions.length === 0) {
    return 0;
  }

  const { end, start } = spanOf(agent.actions);

  return end - start;
}

function laneLine(lane: Lane, longest: number, work: Work): Line {
  const { agent, key, title } = lane;

  const actions = told(agent?.actions ?? []);

  const last = agent?.actions.at(-1);

  const steps =
    actions.length > LIMIT
      ? fit(unitsOf(actions)).flatMap((each) => linesOf(each, work))
      : actions.map((action) => stepLine(action, work));

  const state = laneState(lane, work);

  return {
    ...state,
    key,
    lines: last && !last.call ? [...steps, endLine(last, work)] : steps,
    title,
    track:
      state.mark === 'live' || longest === 0
        ? 1
        : Math.max(SHORTEST_TRACK, laneLength(lane) / longest),
  };
}

function agentLines({ actions, lanes }: Unit, work: Work): Line[] {
  const longest = Math.max(0, ...lanes.map(laneLength));

  return [
    ...actions.map((action) => ({
      ...stepLine(action, work),
      ...(lanes.length > 0 && { mark: 'done' as const, note: undefined }),
    })),
    ...lanes.map((lane) => laneLine(lane, longest, work)),
  ];
}

function retryLines({ actions }: Unit, work: Work): Line[] {
  const [first, ...rest] = actions;

  const last = rest.pop();

  if (!first || !last) {
    return [];
  }

  return [
    ...[
      stepLine(first, work),
      ...unitsOf(rest).flatMap((each) => linesOf(each, work)),
    ].map((line) => ({ ...line, detour: true })),
    { ...stepLine(last, work), note: outputOf(last) },
  ];
}

function linesOf(each: Unit, work: Work): Line[] {
  const { actions, kind, units } = each;

  switch (kind) {
    case 'agents':
      return agentLines(each, work);
    case 'mixed':
      return [
        foldedLine(
          each,
          units.flatMap((inside) => linesOf(inside, work)),
          work
        ),
      ];
    case 'retry':
      return retryLines(each, work);
    case 'same': {
      const lines = actions.map((action) => stepLine(action, work));

      return lines.length === 1 ? lines : [foldedLine(each, lines, work)];
    }
    default:
      return assertNever(kind);
  }
}

function replyLine(action: TraceAction, work: Work): Line {
  const line = endLine(action, work);

  if (!action.failed) {
    return {
      ...line,
      mark: 'reply',
      note: plain(action.model?.detail.text ?? '')
        .replaceAll(/\s+/g, ' ')
        .trim(),
    };
  }

  return modelEnding(action) === 'aborted'
    ? { ...line, mark: 'failed' }
    : { ...line, note: capitalized(modelReason(action)) };
}

export function storyOf(turn: TraceTurn, { running }: Status) {
  const { end, start } = spanOf(turn.actions, turn.start);

  const work = { length: end - start, running };

  const last = turn.actions.at(-1);

  const lines = fit(unitsOf(told(turn.actions))).flatMap((each) =>
    linesOf(each, work)
  );

  return last?.model && !last.call && (last.failed || last.model.detail.text)
    ? [...lines, replyLine(last, work)]
    : lines;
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

  const { end, start } = spanOf(turn.actions, turn.start);

  const time = last && duration(end - start);

  const ended = ending ?? (last && modelEnding(last));

  if (ended) {
    return {
      red: ended !== 'aborted' && ended !== 'reset',
      text: runEndingTitles[ended],
      time,
    };
  }

  if (last?.call?.name === UNCHANGED_TOOL) {
    return { text: actionTitle(last), time };
  }

  if (!last?.model?.detail.text.trim() || last.call) {
    return { text: 'Ended without a reply', time };
  }

  const stopped = stoppedText(turn.actions.flatMap(lanesOf));

  if (stopped) {
    return { text: stopped, time, trouble: true };
  }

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
