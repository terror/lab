import type { Context } from '@earendil-works/chord/context';
import type { AssistantMessage } from '@earendil-works/pi-ai';
import {
  GenerationTask,
  type HookApi,
  defineExtension,
  hook,
} from '@earendil-works/pi-durable';
import { EMPTY_ANSWER } from '@lab/protocol/failure';
import { CONTINUE_PROMPT } from '@lab/protocol/schemas';

import { pages } from '../pages';

const PAGE = 50;

function empty({ content, stopReason }: AssistantMessage) {
  return (
    stopReason === 'stop' &&
    content.every(
      (part) =>
        part.type === 'thinking' || (part.type === 'text' && !part.text.trim())
    )
  );
}

async function continued(api: HookApi, context: Context) {
  for await (const items of pages((cursor) =>
    api.entries({}, PAGE, cursor, context)
  )) {
    const asked = items
      .flatMap(({ model }) => model ?? [])
      .find(({ role }) => role === 'user');

    if (asked) {
      return asked.content === CONTINUE_PROMPT;
    }
  }

  return false;
}

export const answer = defineExtension({
  hooks: [
    hook(GenerationTask, {
      afterResponse: async (message, api, context) => {
        if (empty(message) && (await continued(api, context))) {
          message.stopReason = 'error';
          message.errorMessage = EMPTY_ANSWER;
        }
      },
      onYield: (message) =>
        empty(message)
          ? { kind: 'continue', continue: CONTINUE_PROMPT }
          : undefined,
    }),
  ],
  name: 'lab.answer',
});
