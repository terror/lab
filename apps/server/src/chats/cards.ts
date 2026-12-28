import { defineExtension, section } from '@earendil-works/pi-durable';
import { templates } from '@lab/harness';

export const cards = defineExtension({
  name: 'lab.cards',
  sections: [section('cards', () => templates.cards)],
});
