import preview from '../../../.storybook/preview';
import { StepMark } from './step-mark';

const meta = preview.meta({
  component: StepMark,
  title: 'Components/Step mark',
});

export const Steps = meta.story({
  args: { filled: [], label: 'foo' },
  render: () => (
    <div className='flex gap-3'>
      <StepMark filled={['blue']} label='step 1 of 3' />
      <StepMark filled={['blue', 'yellow']} label='step 2 of 3' />
      <StepMark filled={['blue', 'yellow', 'coral']} label='step 3 of 3' />
    </div>
  ),
});
