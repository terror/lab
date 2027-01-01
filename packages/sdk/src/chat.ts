import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import { applyImmutable } from '@earendil-works/chord/delta';
import {
  type ConversationView,
  type EntryLoader,
  type LiveState,
  type TranscriptItem,
  type TranscriptView,
  ConversationTranscript,
} from '@earendil-works/pi-durable';
import { liveState } from '@lab/protocol/activity';
import type { ChatEvents } from '@lab/protocol/schemas';

import { type Transport, follow } from './stream';

export const chatEvents = [
  'ops',
  'plan',
  'status',
  'value',
] as const satisfies (keyof ChatEvents)[];

export type Gap = Extract<TranscriptItem, { kind: 'gap' }>;

export class ChatTranscript {
  readonly #transcript: ConversationTranscript;
  view?: TranscriptView;

  constructor(load: EntryLoader) {
    this.#transcript = new ConversationTranscript(load);
  }

  get from() {
    return this.#transcript.resume?.from;
  }

  merge(next: ConversationView) {
    return this.#keep(this.#transcript.merge(next));
  }

  async loadEarlier() {
    return this.#keep(await this.#transcript.loadEarlier(BACKGROUND_CONTEXT));
  }

  async fillGap(gap: Gap) {
    return this.#keep(await this.#transcript.fillGap(gap, BACKGROUND_CONTEXT));
  }

  #keep(view: TranscriptView) {
    this.view = view;

    return view;
  }
}

type Listeners = {
  onDown: () => void;
  onError?: (error: unknown) => void;
  // Not fresh when it is what the chat was already doing on connecting.
  onLive: (live: LiveState | undefined, fresh: boolean) => void;
  onPlan?: (plan: ChatEvents['plan']) => void;
  onRefused?: (status: number) => void;
  onStatus: (status: string) => void;
  onView: (view: TranscriptView) => void;
};

export function followChat(
  kept: ChatTranscript,
  connect: (from: number | undefined) => Transport,
  { onLive, onPlan, onStatus, onView, ...links }: Listeners
) {
  let base: ConversationView | undefined;

  const show = (next: ConversationView) => {
    base = next;
    onView(kept.merge(next));
  };

  const handle = (type: string, data: string) => {
    switch (type) {
      case 'ops': {
        if (!base) {
          break;
        }

        const before = liveState(base);

        show(applyImmutable(base, JSON.parse(data) as ChatEvents['ops']));

        const live = liveState(base);

        if (live !== before) {
          onLive(live, true);
        }

        break;
      }
      case 'plan':
        onPlan?.(JSON.parse(data) as ChatEvents['plan']);
        break;
      case 'status':
        if (liveState(base)?.run) {
          onStatus(data);
        }
        break;
      case 'value':
        show(JSON.parse(data) as ChatEvents['value']);
        onLive(liveState(base), false);
        break;
      default:
    }
  };

  return follow((heard) => connect(kept.from)(heard), handle, links);
}
