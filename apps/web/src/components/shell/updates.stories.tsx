import { fn } from 'storybook/test';

import preview from '../../../.storybook/preview';
import { Changelog } from './updates';

const meta = preview.meta({
  component: Changelog,
  tags: ['autodocs'],
  title: 'Patterns/Changelog',
});

export const Default = meta.story({
  args: {
    changes: [
      {
        date: '2026-11-16',
        description:
          'Settings shows spend, tokens, and daily spend for your chats, with breakdowns by model and chat.',
        number: 134,
        title: 'Add a Usage settings page',
      },
      {
        date: '2026-11-16',
        description:
          'Connect a provider from a dialog by choosing it from a list and pasting its key.',
        number: 132,
        title: 'Connect providers from a dialog',
      },
    ],
    onClose: fn(),
  },
});
