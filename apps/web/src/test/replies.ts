import type { LiveRun } from '@/components/chat/run-phase';
import type { Part } from '@/lib/chat/parts';
import { presence } from '@/lib/chat/presence';
import type { Reply, Span } from '@/lib/chat/rows';

type SavedReply = Extract<Reply, { state: 'saved' }>;

export function savedReply(
  parts: readonly Part[],
  rest?: Partial<Pick<SavedReply, 'model' | 'rounds' | 'span'>>
): Reply {
  return {
    entryId: 1,
    key: 'foo',
    kind: 'assistant',
    model: { id: 'foo', provider: 'bar' },
    parts,
    rounds: [],
    span: { end: 0, start: 0 },
    state: 'saved',
    ...rest,
  };
}

export function streamingReply(parts: readonly Part[], span?: Span): Reply {
  return { key: 'foo', kind: 'assistant', parts, span, state: 'streaming' };
}

export function running(step: LiveRun['step'] = { kind: 'busy' }): LiveRun {
  const at = Date.now();

  return {
    clock: {
      at,
      linked: false,
      start: at - presence.bands.verb,
      waited: 0,
    },
    step,
  };
}
