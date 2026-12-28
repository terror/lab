import preview from '../../../.storybook/preview';
import { Mention } from './mention';

const meta = preview.meta({
  component: Mention,
  tags: ['autodocs'],
  title: 'Components/Chat/Mention',
});

export const InAMessage = meta.story({
  render: () => (
    <p className='w-fit rounded-2xl bg-muted px-4 py-2'>
      <Mention>@Lab</Mention> what should we pack for the lake?
    </p>
  ),
});
