import preview from '../../../.storybook/preview';
import { themes } from '../../../.storybook/themes';
import { Switch } from './switch';

const meta = preview.meta({
  component: Switch,
  decorators: [themes],
  parameters: {
    docs: {
      description: {
        component:
          'Turns one thing on or off, and it takes effect at once. In Settings, put it in a Setting row. To pick from a list, use Checkbox.',
      },
    },
  },
  tags: ['autodocs'],
  title: 'Components/Forms/Switch',
});

export const Default = meta.story({
  render: () => (
    <div className='flex items-center gap-6'>
      <Switch aria-label='Off' />
      <Switch aria-label='On' defaultChecked />
      <Switch aria-label='Off and disabled' disabled />
      <Switch aria-label='On and disabled' defaultChecked disabled />
    </div>
  ),
});
