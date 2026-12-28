import preview from '../../../.storybook/preview';
import { themes } from '../../../.storybook/themes';
import { LiveMark } from './live-mark';
import { lookOf, outfitNames } from './outfit';

const meta = preview.meta({
  component: LiveMark,
  decorators: [themes],
  title: 'Components/Lab at work/Outfit',
});

export const Outfits = meta.story({
  render: () => (
    <div className='flex flex-wrap items-end gap-10 pt-6'>
      {outfitNames.map((name) => (
        <LiveMark key={name} className='size-10' outfit={lookOf(name)} />
      ))}
    </div>
  ),
});
