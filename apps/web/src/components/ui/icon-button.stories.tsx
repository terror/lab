import { Ellipsis, Pencil, Trash2 } from 'lucide-react';

import preview from '../../../.storybook/preview';
import { IconButton } from './icon-button';

const meta = preview.meta({
  component: IconButton,
  parameters: {
    docs: {
      description: {
        component:
          'A button that is only an icon. Its name shows on hover and focus. When the name includes what it acts on, pass a shorter `tip`: “Options for Weekend trip” shows “Options”.',
      },
    },
  },
  tags: ['autodocs'],
  title: 'Components/Actions/Icon button',
});

export const Default = meta.story({
  args: { children: <Pencil aria-hidden='true' />, label: 'Edit' },
});

export const ShortTip = meta.story({
  args: {
    children: <Ellipsis aria-hidden='true' />,
    label: 'Options for Weekend trip',
    tip: 'Options',
  },
});

export const Sizes = meta.story({
  args: { label: 'Delete' },
  render: ({ label }) => (
    <div className='flex items-center gap-2'>
      <IconButton label={label}>
        <Trash2 aria-hidden='true' />
      </IconButton>
      <IconButton label={label} size='icon-sm'>
        <Trash2 aria-hidden='true' />
      </IconButton>
      <IconButton label={label} size='icon-xs'>
        <Trash2 aria-hidden='true' />
      </IconButton>
    </div>
  ),
});
