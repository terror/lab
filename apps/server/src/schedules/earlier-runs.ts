import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import type { Message } from '@earendil-works/pi-ai';
import type { ConversationId } from '@earendil-works/pi-durable';

import { harness } from '../core/harness';
import { messageSchedule } from '../transcript/message-entry';

const ANSWERS_LENGTH = 40_000;

type Part = { messages: Message[]; task: number | undefined };

function parts(
  messages: readonly Message[],
  tasks: ReadonlyMap<number, number>
) {
  const found: Part[] = [{ messages: [], task: undefined }];

  for (const message of messages) {
    if (message.role === 'user') {
      found.push({ messages: [], task: tasks.get(message.timestamp) });
    }

    found.at(-1)?.messages.push(message);
  }

  return found;
}

function answerOf(messages: readonly Message[]) {
  const last = messages.findLast((message) => message.role === 'assistant');

  if (last?.stopReason !== 'stop' && last?.stopReason !== 'length') {
    return undefined;
  }

  const content = last.content.filter((part) => part.type === 'text');

  const length = content.reduce((total, { text }) => total + text.length, 0);

  return length > 0 ? { length, message: { ...last, content } } : undefined;
}

export function shortenRuns(
  messages: readonly Message[],
  tasks: ReadonlyMap<number, number>
) {
  const lengths = new Map<number, number>();

  let latest = true;

  return parts(messages, tasks)
    .toReversed()
    .map((part) => {
      const { task } = part;

      if (task === undefined) {
        return part.messages;
      }

      if (latest) {
        latest = false;

        return part.messages;
      }

      const answer = answerOf(part.messages);

      const length = lengths.get(task) ?? 0;

      const shown = answer && length < ANSWERS_LENGTH;

      if (shown) {
        lengths.set(task, length + answer.length);
      }

      return part.messages.flatMap((message): Message[] => {
        if (message.role === 'system') {
          return [message];
        }

        return shown && message.role === 'user'
          ? [message, answer.message]
          : [];
      });
    })
    .toReversed()
    .flat();
}

export async function runTasks(id: ConversationId) {
  const conversation = await harness().conversation(id, BACKGROUND_CONTEXT);

  const { contributions, entries } = (await conversation?.context(
    BACKGROUND_CONTEXT
  )) ?? { contributions: [], entries: [] };

  return new Map(
    entries.flatMap((entry, index) => {
      const task = messageSchedule(entry)?.task;

      return task === undefined
        ? []
        : (contributions[index] ?? []).map(
            ({ timestamp }) => [timestamp, task] as const
          );
    })
  );
}
