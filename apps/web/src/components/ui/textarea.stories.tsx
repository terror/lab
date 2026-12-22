import preview from '../../../.storybook/preview';
import { themes } from '../../../.storybook/themes';
import { Textarea } from './textarea';

const meta = preview.meta({
  args: { 'aria-label': 'Instructions' },
  component: Textarea,
  decorators: [themes],
  parameters: {
    docs: {
      description: {
        component:
          'Text that runs over more than one line. It grows as you type.',
      },
    },
  },
  tags: ['autodocs'],
  title: 'Components/Forms/Textarea',
});

export const Default = meta.story({
  args: { placeholder: 'How should Lab answer you?' },
});

export const Invalid = meta.story({
  args: { 'aria-invalid': true, defaultValue: 'foo' },
});

export const Disabled = meta.story({
  args: { defaultValue: 'foo', disabled: true },
});
