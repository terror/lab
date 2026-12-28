import preview from '../../../.storybook/preview';
import { themes } from '../../../.storybook/themes';
import { ReadingFlask } from './reading-flask';

const meta = preview.meta({
  component: ReadingFlask,
  decorators: [themes],
  tags: ['autodocs'],
  title: 'Components/Status/Reading flask',
});

export const Unknown = meta.story({ args: { label: 'Reading notes.txt' } });

export const Started = meta.story({
  args: { label: 'Reading book.pdf', value: 0.1, valueText: 'Page 66 of 661' },
});

export const Halfway = meta.story({
  args: { label: 'Reading book.pdf', value: 0.5, valueText: 'Page 330 of 661' },
});

export const Full = meta.story({
  args: { label: 'Reading book.pdf', value: 1, valueText: 'Finishing…' },
});
