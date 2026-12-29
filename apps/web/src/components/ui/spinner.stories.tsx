import { Button } from '@/components/ui/button';

import preview from '../../../.storybook/preview';
import { themes } from '../../../.storybook/themes';
import { Spinner } from './spinner';

const meta = preview.meta({
  component: Spinner,
  decorators: [themes],
  parameters: {
    docs: {
      description: {
        component:
          'A ring of pixels that chases around while something is on its way. It takes the color of the text around it and holds still with reduced motion. It is hidden from screen readers, so mark the control it sits in with aria-busy.',
      },
    },
  },
  tags: ['autodocs'],
  title: 'Components/Status/Spinner',
});

export const Default = meta.story({ render: () => <Spinner /> });

export const InButton = meta.story({
  render: () => (
    <Button
      aria-busy
      aria-label='Send'
      className='rounded-full disabled:opacity-100'
      disabled
      size='icon'
    >
      <Spinner />
    </Button>
  ),
});
