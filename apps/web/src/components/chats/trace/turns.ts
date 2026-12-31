import type { TraceStep } from '@/lib/data/trace';
import { DENIED, readApproval, readError } from '@lab/protocol/details';
import { CONTINUE_PROMPT } from '@lab/protocol/schemas';

type Detail = TraceStep['detail'];

type Of<Kind extends Detail['kind']> = TraceStep & {
  detail: Extract<Detail, { kind: Kind }>;
};

export type ModelStep = Of<'model'>;

export type ToolStep = Of<'tool'>;

export type TraceAction = {
  agents: readonly TraceAgent[];
  call?: ModelStep['detail']['calls'][number];
  end: number;
  failed: boolean;
  key: string;
  leads: boolean;
  missed: boolean;
  model?: ModelStep;
  repeated: boolean;
  start: number;
  step: TraceStep;
  tool?: ToolStep;
};

export type TraceAgent = {
  actions: readonly TraceAction[];
  key: string;
  steps: readonly TraceStep[];
  title: string;
};

export type TraceTurn = {
  actions: readonly TraceAction[];
  key: string;
  message?: TraceStep;
  start: number;
  steps: readonly TraceStep[];
};

type Agents = ReadonlyMap<string, readonly TraceStep[]>;

function isModel(step: TraceStep): step is ModelStep {
  return step.detail.kind === 'model';
}

function isTool(step: TraceStep): step is ToolStep {
  return step.detail.kind === 'tool';
}

export function isNudge({ text }: TraceStep) {
  return text === CONTINUE_PROMPT;
}

function isTurn(step: TraceStep) {
  return (
    step.agent === null && step.detail.kind === 'message' && !isNudge(step)
  );
}

function cacheMisses(steps: readonly TraceStep[]) {
  const missed = new Set<number>();

  let cached = 0;

  for (const step of steps) {
    if (!isModel(step) || step.failed) {
      continue;
    }

    const { cacheRead, cacheWrite } = step.detail;

    if (cacheRead < cached / 2) {
      missed.add(step.id);
    }

    cached = cacheRead + cacheWrite;
  }

  return missed;
}

function agentsOf(callId: string, agents: Agents): TraceAgent[] {
  const lanes = Map.groupBy(
    agents.get(callId) ?? [],
    ({ agent }) => agent?.id ?? 0
  );

  return [...lanes].map(([id, steps]) => ({
    actions: actionsOf(steps, agents),
    key: `agent:${id}`,
    steps,
    title: steps[0]?.agent?.title ?? '',
  }));
}

function actionsOf(steps: readonly TraceStep[], agents: Agents): TraceAction[] {
  const results = new Map(
    steps.filter(isTool).map((step) => [step.detail.callId, step])
  );

  const called = new Set(
    steps
      .filter(isModel)
      .flatMap(({ detail }) => detail.calls.map(({ id }) => id))
  );

  const missed = cacheMisses(steps);

  const prompt = steps.find(({ detail }) => detail.kind === 'system');

  let clock = 0;

  const actions = steps.flatMap((step): TraceAction[] => {
    if (isTool(step) && called.has(step.detail.callId)) {
      return [];
    }

    const start = step.at === null ? clock : Date.parse(step.at);

    const plain = {
      agents: [],
      end: start,
      failed: step.failed,
      key: String(step.id),
      leads: true,
      missed: missed.has(step.id),
      repeated: step.detail.kind === 'system' && step !== prompt,
      start,
      step,
    };

    if (!isModel(step)) {
      clock = start;

      return [plain];
    }

    const replied = start + step.detail.durationMs;

    clock = replied;

    if (step.detail.calls.length === 0) {
      return [{ ...plain, end: replied, model: step }];
    }

    return step.detail.calls.map((call, index) => {
      const tool = results.get(call.id);

      const end = tool?.at ? Math.max(replied, Date.parse(tool.at)) : replied;

      clock = Math.max(clock, end);

      const ran = tool?.detail.durationMs ?? end - replied;

      return {
        ...plain,
        agents: agentsOf(call.id, agents),
        call,
        end,
        failed: tool ? tool.failed : step.failed,
        key: `${step.id}:${call.id}`,
        leads: index === 0,
        missed: plain.missed && index === 0,
        model: step,
        start: index === 0 ? start : end - ran,
        step: tool ?? step,
        tool,
      };
    });
  });

  return actions;
}

export function traceTurns(steps: readonly TraceStep[]): TraceTurn[] {
  const agents = Map.groupBy(
    steps.filter(({ agent }) => agent !== null),
    ({ agent }) => agent?.callId ?? ''
  );

  const actions = actionsOf(
    steps.filter(({ agent }) => agent === null),
    agents
  );

  const starts = steps.flatMap((step, index) => (isTurn(step) ? [index] : []));

  const bounds = starts[0] === 0 ? starts : [0, ...starts];

  return bounds.flatMap((from, index) => {
    const own = steps.slice(from, bounds[index + 1]);

    const [first] = own;

    if (!first) {
      return [];
    }

    const ids = new Set(own.map(({ id }) => id));

    const inside = actions.filter(
      ({ model, step }) => ids.has((model ?? step).id) && !isTurn(step)
    );

    return [
      {
        actions: inside,
        key: `turn:${first.id}`,
        message: isTurn(first) ? first : undefined,
        start:
          first.at === null ? (inside[0]?.start ?? 0) : Date.parse(first.at),
        steps: own,
      },
    ];
  });
}

export function runTurns(turns: readonly TraceTurn[], entryId: number) {
  return turns.filter(({ steps }) => steps.some(({ id }) => id === entryId));
}

export function outcomeOf({ failed, tool }: TraceAction) {
  const details = tool?.detail.details;

  if (readApproval(details)?.decision === DENIED) {
    return 'declined';
  }

  if (!tool || readError(details)?.kind === 'aborted') {
    return 'stopped';
  }

  return failed ? 'failed' : 'done';
}

export function spanOf(
  actions: readonly TraceAction[],
  from = Math.min(...actions.map(({ start }) => start))
) {
  return { end: Math.max(from, ...actions.map(({ end }) => end)), start: from };
}

export function costOf(steps: readonly TraceStep[]) {
  return steps
    .filter(isModel)
    .reduce((total, { detail }) => total + detail.cost, 0);
}

export function everyAction(actions: readonly TraceAction[]): TraceAction[] {
  return actions.flatMap((action) => [
    action,
    ...action.agents.flatMap((agent) => everyAction(agent.actions)),
  ]);
}

export function errorOf({ model, step }: TraceAction) {
  if (step !== model) {
    return step.text;
  }

  return model.detail.error ?? 'Stopped before it finished.';
}

type Place = {
  agents: readonly TraceAgent[];
  lane: readonly TraceAction[];
};

function placeIn(lane: readonly TraceAction[], key: string): Place | undefined {
  if (lane.some((action) => action.key === key)) {
    return { agents: [], lane };
  }

  for (const agent of lane.flatMap(({ agents }) => agents)) {
    const place = placeIn(agent.actions, key);

    if (place) {
      return { ...place, agents: [agent, ...place.agents] };
    }
  }

  return undefined;
}

export function placeOf(turns: readonly TraceTurn[], key: string) {
  for (const turn of turns) {
    const place = placeIn(turn.actions, key);

    if (place) {
      return { ...place, turn };
    }
  }

  return undefined;
}

export function contextOf(steps: readonly TraceStep[], model: ModelStep) {
  const lane = steps.filter(({ agent }) => agent?.id === model.agent?.id);

  const before = lane.slice(0, lane.indexOf(model));

  const head = before.findLast((step) => step.head !== null)?.head ?? 0;

  const omitted = new Set(before.flatMap(({ omits }) => omits));

  const seen = (step: TraceStep) => step.id >= head && !omitted.has(step.id);

  const cut = before.findLastIndex(isModel) + 1;

  return {
    earlier: before.slice(0, cut).filter(seen),
    fresh: before.slice(cut).filter(seen),
    next: lane.slice(lane.indexOf(model) + 1).find(isModel),
    previous: before.findLast(
      (step): step is ModelStep => isModel(step) && !step.failed
    ),
  };
}
