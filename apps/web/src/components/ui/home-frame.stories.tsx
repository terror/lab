import { useState } from 'react';

import preview from '../../../.storybook/preview';
import { themes } from '../../../.storybook/themes';
import { Button } from './button';
import { HomeFrame } from './home-frame';

const meta = preview.meta({
  component: HomeFrame,
  decorators: [themes],
  parameters: {
    docs: {
      description: {
        component:
          'The frame of the home page. The message box’s top edge sits at --home-anchor: 38% of the panel’s height. A short panel holds it at 14rem so the heading and brief still fit, and a very short one raises it so the box stays on screen. What goes above it grows upward from that line, so content that arrives late never moves the box you are about to type in. The frame fills its parent, so give that a height.',
      },
    },
  },
  tags: ['autodocs'],
  title: 'Components/Layout/Home frame',
});

function Frame() {
  const [arrived, setArrived] = useState(false);

  return (
    <div className='flex h-150 w-80 flex-col rounded-card border'>
      <HomeFrame
        above={
          <>
            <p className='text-xl font-semibold'>What are we working on?</p>
            {arrived && (
              <p className='text-sm text-muted-foreground'>
                While you were out, 1 chat finished.
              </p>
            )}
          </>
        }
      >
        <div className='rounded-card border p-4 text-sm text-muted-foreground'>
          Ask anything…
        </div>
        <div className='flex justify-center pt-5'>
          <Button
            onClick={() => setArrived(!arrived)}
            size='sm'
            variant='outline'
          >
            {arrived ? 'Clear the news' : 'Let the news arrive'}
          </Button>
        </div>
      </HomeFrame>
    </div>
  );
}

export const Default = meta.story({ render: () => <Frame /> });
