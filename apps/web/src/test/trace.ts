import type { ModelStep } from '@/components/chats/trace/turns';
import type { TraceStep } from '@/lib/data/trace';

type Agent = TraceStep['agent'];

export function step(
  id: number,
  detail: TraceStep['detail'],
  rest: Partial<TraceStep> = {}
): TraceStep {
  return {
    agent: null,
    at: new Date(id * 1_000).toISOString(),
    detail,
    facts: [],
    failed: false,
    head: null,
    id: id as TraceStep['id'],
    omits: [],
    text: 'foo',
    title: 'foo',
    ...rest,
  };
}

export function model(
  id: number,
  calls: string[] = [],
  detail: Partial<ModelStep['detail']> = {},
  rest: Partial<TraceStep> = {}
) {
  return step(
    id,
    {
      cacheRead: 0,
      cacheWrite: 0,
      calls: calls.map((call) => ({ args: {}, id: call, name: 'foo' })),
      cost: 1,
      durationMs: 500,
      error: null,
      input: 0,
      kind: 'model',
      model: 'foo',
      output: 0,
      stopReason: 'stop',
      text: '',
      thinking: '',
      thinkingLevel: null,
      ...detail,
    },
    rest
  );
}

export function tool(
  id: number,
  callId: string,
  rest: Partial<TraceStep> = {}
) {
  return step(
    id,
    { callId, details: null, durationMs: 100, kind: 'tool' },
    rest
  );
}

export function message(id: number, agent: Agent = null) {
  return step(id, { kind: 'message' }, { agent });
}

export const agent = { callId: 'bar', id: 9, title: 'baz' } as Agent;
