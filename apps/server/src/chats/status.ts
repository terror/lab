import type {
  ConversationId,
  ConversationView,
} from '@earendil-works/pi-durable';
import {
  completeHelper,
  helperModels,
  plainTitle,
  templates,
} from '@lab/harness';
import { agentState, liveState } from '@lab/protocol/activity';
import { HTTPException } from 'hono/http-exception';

import { report } from '../core/report';
import { models } from '../models/models';
import { requirePayer } from '../transcript/payer';
import { recordHelperUsage } from '../usage/helpers';
import { checkSpend } from '../usage/spend';

const INTERVAL_MS = 2_500;

const MIN_GROWTH = 160;

const WINDOW = 1_500;

function thinking(view: ConversationView) {
  return (liveState(view)?.generation?.message?.content ?? [])
    .map((part) => (part.type === 'thinking' ? part.thinking : ''))
    .join('');
}

type Send = (status: string) => Promise<void>;

class Channel {
  #at = 0;
  readonly controller = new AbortController();
  readonly #id: ConversationId;
  readonly listeners = new Set<Send>();
  #pending = false;
  #summarized = 0;

  constructor(id: ConversationId) {
    this.#id = id;
  }

  async report(view: ConversationView) {
    const text = thinking(view);

    const chosen = agentState(view)?.model;

    if (text.length < this.#summarized) {
      this.#summarized = 0;
    }

    if (
      !chosen ||
      this.#pending ||
      text.length - this.#summarized < MIN_GROWTH ||
      Date.now() - this.#at < INTERVAL_MS
    ) {
      return;
    }

    this.#pending = true;
    this.#summarized = text.length;
    this.#at = Date.now();

    const { signal } = this.controller;

    try {
      await checkSpend(await requirePayer(this.#id));

      const [model] = helperModels(models, chosen);

      if (!model) {
        return;
      }

      const answer = await completeHelper(models, [model], {
        conversationId: this.#id,
        input: text.slice(-WINDOW),
        maxTokens: 24,
        onUsage: (message) => recordHelperUsage(this.#id, 'status', message),
        prompt: templates.status,
        signal,
      });

      const status = plainTitle(answer?.text ?? '');

      if (answer?.message.stopReason !== 'error' && status && !signal.aborted) {
        await Promise.allSettled(
          [...this.listeners].map((send) => send(status))
        );
      }
    } catch (error) {
      if (!signal.aborted && !(error instanceof HTTPException)) {
        report(error);
      }
    } finally {
      this.#pending = false;
    }
  }
}

const channels = new Map<ConversationId, Channel>();

export function subscribeStatus(id: ConversationId, send: Send) {
  const channel = channels.get(id) ?? new Channel(id);

  channels.set(id, channel);

  channel.listeners.add(send);

  return {
    report: (view: ConversationView) => channel.report(view),
    unsubscribe: () => {
      channel.listeners.delete(send);

      if (channel.listeners.size === 0) {
        channel.controller.abort();
        channels.delete(id);
      }
    },
  };
}
