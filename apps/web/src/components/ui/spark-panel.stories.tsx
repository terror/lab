import preview from '../../../.storybook/preview';
import { SparkPanel } from './spark-panel';

const meta = preview.meta({
  component: SparkPanel,
  title: 'Components/Spark panel',
});

export const Default = meta.story({
  args: { className: 'h-80 w-120' },
});
