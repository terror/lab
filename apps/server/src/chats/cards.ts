import { defineExtension, section } from '@earendil-works/pi-durable';
import { cardPrompt } from '@lab/harness/cards';

export const cards = defineExtension({
  name: 'lab.cards',
  sections: [section('cards', () => cardPrompt)],
});
