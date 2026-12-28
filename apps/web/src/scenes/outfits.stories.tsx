import { LiveMark } from '@/components/ui/live-mark';

import preview from '../../.storybook/preview';
import { themes } from '../../.storybook/themes';
import { sceneFor, sceneOptions } from './scenes';

const meta = preview.meta({
  component: LiveMark,
  decorators: [themes],
  title: 'Patterns/Home scene outfits',
});

export const Outfits = meta.story({
  render: () => (
    <div className='flex flex-wrap items-end gap-14 pt-10'>
      {sceneOptions.slice(2).map(({ value }) => (
        <LiveMark
          key={value}
          className='size-10'
          outfit={sceneFor(value, new Date())?.outfit}
        />
      ))}
    </div>
  ),
});
