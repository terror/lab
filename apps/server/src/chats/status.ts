import {
  AgentDoc,
  type AgentState,
  type ConversationId,
  type ConversationView,
  LiveDoc,
  type LiveState,
} from '@earendil-works/pi-durable';
import { completeHelper, helperModels, plainTitle } from '@lab/harness';

import { models } from '../models/models';
import { recordHelperUsage } from '../usage/helpers';

const PROMPT =
  'You label what an assistant is doing from a passage of its private reasoning. Reply with one phrase of two to six words that starts with a present participle, like "Comparing train routes". No quotes or final punctuation.';

const INTERVAL_MS = 2_500;

const MIN_GROWTH = 160;

const WINDOW = 1_500;

function thinking(view: ConversationView) {
  const live = view.docs[LiveDoc.definition.kind] as LiveState | undefined;

  return (live?.generation?.message?.content ?? [])
    .map((part) => (part.type === 'thinking' ? part.thinking : ''))
    .join('');
}

type Send = (status: string) => Promise<void>;

class StatusReporter {
  #at = 0;
  #id: ConversationId;
  #pending = false;
  #send: Send;
  #signal: AbortSignal;
  #summarized = 0;

  constructor(id: ConversationId, send: Send, signal: AbortSignal) {
    this.#id = id;
    this.#send = send;
    this.#signal = signal;
  }

  async report(view: ConversationView) {
    const text = thinking(view);

    const agent = view.docs[AgentDoc.definition.kind] as AgentState | undefined;

    const [model] = helperModels(models, agent?.model);

    if (text.length < this.#summarized) {
      this.#summarized = 0;
    }

    if (
      !model ||
      this.#pending ||
      text.length - this.#summarized < MIN_GROWTH ||
      Date.now() - this.#at < INTERVAL_MS
    ) {
      return;
    }

    this.#pending = true;
    this.#summarized = text.length;
    this.#at = Date.now();

    try {
      const answer = await completeHelper(models, [model], {
        conversationId: this.#id,
        input: text.slice(-WINDOW),
        maxTokens: 24,
        onUsage: (message) => recordHelperUsage(this.#id, 'status', message),
        prompt: PROMPT,
        signal: this.#signal,
      });

      const status = plainTitle(answer?.text ?? '');

      if (
        answer?.message.stopReason !== 'error' &&
        status &&
        !this.#signal.aborted
      ) {
        await this.#send(status);
      }
    } catch (error) {
      if (!this.#signal.aborted) {
        console.error(error);
      }
    } finally {
      this.#pending = false;
    }
  }
}

type Channel = {
  controller: AbortController;
  listeners: Set<Send>;
  reporter: StatusReporter;
};

const channels = new Map<ConversationId, Channel>();

function channel(id: ConversationId) {
  const existing = channels.get(id);

  if (existing) {
    return existing;
  }

  const controller = new AbortController();

  const listeners = new Set<Send>();

  const reporter = new StatusReporter(
    id,
    async (status) => {
      await Promise.allSettled([...listeners].map((send) => send(status)));
    },
    controller.signal
  );

  const created = { controller, listeners, reporter };

  channels.set(id, created);

  return created;
}

export function subscribeStatus(id: ConversationId, send: Send) {
  const subscribed = channel(id);

  subscribed.listeners.add(send);

  return {
    report: (view: ConversationView) => subscribed.reporter.report(view),
    unsubscribe: () => {
      if (!subscribed.listeners.delete(send)) {
        return;
      }

      if (subscribed.listeners.size === 0) {
        subscribed.controller.abort();

        if (channels.get(id) === subscribed) {
          channels.delete(id);
        }
      }
    },
  };
}
