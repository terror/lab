import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';

import preview from '../../../.storybook/preview';
import { themes } from '../../../.storybook/themes';
import { SettingRow } from './setting-row';

const meta = preview.meta({
  component: SettingRow,
  decorators: [themes],
  parameters: {
    docs: {
      description: {
        component:
          'One setting: its name, a line about it if the name isn’t enough, and one control. Pass htmlFor with a switch so the whole row toggles it.',
      },
    },
  },
  tags: ['autodocs'],
  title: 'Components/Lists/Setting row',
});

export const Rows = meta.story({
  render: () => (
    <ul className='flex flex-col gap-0.5'>
      <SettingRow
        control={<Switch aria-label='Notifications' defaultChecked />}
        description='On this device, while Lab is open in the background.'
        label='When a chat needs you or finishes'
      />
      <SettingRow
        control={
          <Button size='sm' variant='outline'>
            Export
          </Button>
        }
        label='Export your data'
      />
    </ul>
  ),
});
