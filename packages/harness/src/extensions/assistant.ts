import type { Context } from '@earendil-works/chord/context';
import {
  type ConversationId,
  type DocumentReader,
  defineExtension,
  section,
} from '@earendil-works/pi-durable';

export type Timezone = (
  conversationId: ConversationId,
  read: DocumentReader,
  context: Context
) => Promise<string>;

export function assistant(timezone: Timezone) {
  return defineExtension({
    name: 'lab.assistant',
    sections: [
      section('identity', () => 'You are Lab, a helpful assistant.'),
      section(
        'formatting',
        () =>
          'Replies render as markdown. Draw flowcharts, sequence diagrams, state machines, and other diagrams in ```mermaid code blocks; they render as diagrams in the chat.'
      ),
      section(
        'date',
        async ({ conversationId, read }, context) =>
          `Today is ${new Date().toLocaleDateString('en-US', {
            dateStyle: 'full',
            timeZone: await timezone(conversationId, read, context),
          })}.`
      ),
    ],
  });
}
