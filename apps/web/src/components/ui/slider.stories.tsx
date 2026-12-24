import preview from '../../../.storybook/preview';
import { themes } from '../../../.storybook/themes';
import { Slider } from './slider';

const meta = preview.meta({
  component: Slider,
  decorators: [themes],
  tags: ['autodocs'],
  title: 'Components/Inputs/Slider',
});

export const Default = meta.story({
  args: { defaultValue: [16], label: 'Font size', max: 24, min: 12 },
});

export const Disabled = meta.story({
  args: { defaultValue: [16], disabled: true, label: 'Font size', max: 24 },
});
