import type { Context } from '@earendil-works/chord/context';
import {
  type ConversationId,
  type DocumentReader,
  defineExtension,
  section,
} from '@earendil-works/pi-durable';

import { templates } from '../prompts';

export type Timezone = (
  conversationId: ConversationId,
  read: DocumentReader,
  context: Context
) => Promise<string>;

export function assistant(timezone: Timezone) {
  return defineExtension({
    name: 'lab.assistant',
    sections: [
      section('identity', () => templates.identity),
      section('formatting', () => templates.formatting),
      section('date', async ({ conversationId, read }, context) =>
        templates.date({
          today: new Date().toLocaleDateString('en-US', {
            dateStyle: 'full',
            timeZone: await timezone(conversationId, read, context),
          }),
        })
      ),
    ],
  });
}
