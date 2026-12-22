import { defineExtension, section } from '@earendil-works/pi-durable';
import { cardPrompt } from '@lab/harness/cards';

import { policy } from '../core/policy';
import { requireOwner } from '../core/records';

export const cards = defineExtension({
  name: 'lab.cards',
  sections: [
    section('cards', async ({ conversationId }) =>
      (await policy(await requireOwner(conversationId))).cards
        ? cardPrompt
        : undefined
    ),
  ],
});
