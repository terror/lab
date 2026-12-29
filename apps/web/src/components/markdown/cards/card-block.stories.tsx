import { cardExample } from '@lab/protocol/cards';

import preview from '../../../../.storybook/preview';
import { themes } from '../../../../.storybook/themes';
import { Choose } from '../../../lib/chat/choose';
import { CardBlock } from './card-block';

const table = `root = Card([options, next])
options = Table(["", "Train", "Car"], [["Time", "2h 40m", "3h 10m"], ["Cost", "$58", "$41"], ["Good for", "Reading on the way", "Stopping for lunch"]])
next = Choices([train, car])
train = Choice("Plan the train trip")
car = Choice("Plan the drive")`;

const steps = `root = Card([steps])
steps = Steps([soak, rest, bake])
soak = Step("Soak the beans", "Overnight, in twice as much water.")
rest = Step("Rest the dough", "One hour, covered.")
bake = Step("Bake")`;

const meta = preview.meta({
  args: { isIncomplete: false, language: 'card' },
  component: CardBlock,
  decorators: [
    themes,
    (Story) => (
      <Choose value={() => undefined}>
        <div className='max-w-2xl'>
          <Story />
        </div>
      </Choose>
    ),
  ],
  parameters: {
    docs: {
      description: {
        component:
          'Part of a reply that Lab draws instead of writing: key numbers, amounts to compare, options side by side, or steps. A card that can’t be shown in full becomes plain text.',
      },
    },
  },
  tags: ['autodocs'],
  title: 'Components/Lab at work/Card in a reply',
});

export const Numbers = meta.story({ args: { code: cardExample } });

export const Options = meta.story({ args: { code: table } });

export const Steps = meta.story({ args: { code: steps } });

export const Unreadable = meta.story({
  args: { code: 'root = Card([Pie("Groceries", "$604")])' },
});
