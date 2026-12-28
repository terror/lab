import { defineExtension, section } from '@earendil-works/pi-durable';
import { cardPrompt } from '@lab/protocol/cards';

export const cards = defineExtension({
  name: 'lab.cards',
  sections: [section('cards', () => cardPrompt)],
});
