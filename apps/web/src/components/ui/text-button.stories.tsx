import preview from '../../../.storybook/preview';
import { TextButton } from './text-button';

const meta = preview.meta({
  component: TextButton,
  parameters: {
    docs: {
      description: {
        component:
          'A small action that reads as text, such as “Show more” under a long passage. It takes no room of its own, and still gets a 44px hit area on touch screens.',
      },
    },
  },
  tags: ['autodocs'],
  title: 'Components/Text button',
});

export const Default = meta.story({
  args: { children: 'Show more' },
});

export const UnderText = meta.story({
  render: () => (
    <div className='flex w-72 flex-col items-start gap-1 text-sm'>
      <p className='line-clamp-2'>
        Water the balcony herbs every other morning, and skip the days when rain
        is forecast for the afternoon.
      </p>
      <TextButton>Show more</TextButton>
    </div>
  ),
});
