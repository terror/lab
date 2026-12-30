import { assertNever } from './assert';
import { conversationTitle } from './chats';
import type { RunEnding } from './schemas';

export const runEndingTitles = {
  aborted: 'Stopped',
  busy_provider:
    'Couldn’t answer because the provider is busy or limiting requests',
  faulted: 'Couldn’t finish this answer',
  interrupted: 'Couldn’t finish this answer because Lab restarted',
  length_limit: 'Couldn’t finish within the length limit for one answer',
  low_balance:
    'Couldn’t answer because the balance with the provider is too low',
  missing_model: 'Couldn’t answer because this model isn’t available',
  model_error: 'Couldn’t get an answer from the model',
  no_answer: 'Couldn’t finish because the model stopped without answering',
  no_model: 'Couldn’t answer because no model is available for this chat',
  nothing_to_answer: 'There was nothing to answer',
  orphaned: 'Couldn’t resume this answer',
  provider_limit:
    'Couldn’t answer because a spending limit set with the provider was reached',
  rejected_key: 'Couldn’t answer because the provider didn’t accept its key',
  reset: 'The chat was reset before it was answered',
  restart_limit: 'Couldn’t finish this answer after several tries',
  small_context:
    'Couldn’t answer because this model’s context length is set below 32,000 tokens',
  spend_limit: 'Couldn’t finish because this month’s limit was reached',
  turn_limit: 'Couldn’t finish within the tool use limit for one answer',
} satisfies Record<RunEnding, string>;

type Finished = {
  failure?: RunEnding | null;
  finishedAt: string;
  id: number;
  preview: string;
  title: string | null;
};

type Said = {
  from: string;
  id: number;
  mentioned?: boolean;
  preview: string;
  sentAt: string;
  title: string | null;
};

export const LOCATION_QUESTION = 'Share where you are?';

type Ask = { callId: string } & (
  | { action: string; kind: 'approval' }
  | { kind: 'location' }
  | { kind: 'question'; question: string }
);

type Waiting = { ask: Ask | null; id: number; title: string | null };

export function finishedKey({
  finishedAt,
  id,
}: Pick<Finished, 'finishedAt' | 'id'>) {
  return `${id} ${finishedAt}`;
}

export function saidKey({ id, sentAt }: Pick<Said, 'id' | 'sentAt'>) {
  return `${id} ${sentAt}`;
}

export function waitingKey({ ask, id }: Pick<Waiting, 'ask' | 'id'>) {
  return `${id} ${ask?.callId}`;
}

function wanted(ask: Ask | null) {
  if (!ask) {
    return '';
  }

  switch (ask.kind) {
    case 'approval':
      return ask.action;
    case 'location':
      return LOCATION_QUESTION;
    case 'question':
      return ask.question;
    default:
      return assertNever(ask);
  }
}

function oneLine(text: string) {
  return text.replace(/\s+/g, ' ').trim();
}

export function alertsFor({
  finished,
  messages,
  needsYou,
}: {
  finished: readonly Finished[];
  messages: readonly Said[];
  needsYou: readonly Waiting[];
}) {
  return [
    ...needsYou.map((chat) => ({
      body: wanted(chat.ask),
      id: chat.id,
      key: waitingKey(chat),
      title: `Needs you · ${conversationTitle(chat.title)}`,
    })),
    ...messages.map((chat) => ({
      body: oneLine(chat.preview),
      id: chat.id,
      key: saidKey(chat),
      title: `${chat.from}${chat.mentioned ? ' mentioned you' : ''} · ${conversationTitle(chat.title)}`,
    })),
    ...finished.map((chat) => ({
      body: chat.failure
        ? runEndingTitles[chat.failure]
        : oneLine(chat.preview),
      id: chat.id,
      key: finishedKey(chat),
      title: conversationTitle(chat.title),
    })),
  ];
}
