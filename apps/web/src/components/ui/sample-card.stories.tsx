import preview from '../../../.storybook/preview';
import { themes } from '../../../.storybook/themes';
import { SampleCard } from './sample-card';
import { pictureNames } from './sample-pictures';

const meta = preview.meta({
  component: SampleCard,
  decorators: [themes],
  title: 'Components/Lab at work/Sample card',
});

export const Pictures = meta.story({
  render: () => (
    <div className='flex w-72 flex-col gap-2'>
      {pictureNames.map((name) => (
        <SampleCard
          key={name}
          caption='What you get'
          picture={name}
          title={name}
        />
      ))}
    </div>
  ),
});
