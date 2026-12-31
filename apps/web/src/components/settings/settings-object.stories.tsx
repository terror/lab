import { keysOf } from '@/lib/utils';
import { sceneFor, sceneOptions } from '@/scenes/scenes';

import preview from '../../../.storybook/preview';
import { themes } from '../../../.storybook/themes';
import { objects } from './objects';
import { SettingsObject } from './settings-object';

const meta = preview.meta({
  component: SettingsObject,
  decorators: [themes],
  title: 'Patterns/Settings objects',
});

export const Objects = meta.story({
  render: () => (
    <div className='flex flex-col gap-10'>
      {sceneOptions.slice(1).map(({ value }) => (
        <div key={value} className='flex flex-wrap items-end gap-8'>
          {keysOf(objects).map((section) => (
            <SettingsObject
              key={section}
              scene={sceneFor(value, new Date())}
              section={section}
            />
          ))}
        </div>
      ))}
    </div>
  ),
});
