import { useState } from 'react';

import preview from '../../../.storybook/preview';
import { themes } from '../../../.storybook/themes';
import { Button } from './button';
import { TaskClock } from './task-clock';

const meta = preview.meta({
  component: TaskClock,
  decorators: [themes],
  tags: ['autodocs'],
  title: 'Components/Status/Task clock',
});

export const NeverRun = meta.story({ args: {} });

export const Halfway = meta.story({ args: { progress: 0.5 } });

export const Paused = meta.story({ args: { paused: true } });

function Winding() {
  const [paused, setPaused] = useState(true);

  return (
    <div className='flex items-center gap-4'>
      <TaskClock paused={paused} progress={0.3} />
      <Button onClick={() => setPaused(!paused)} size='sm' variant='outline'>
        {paused ? 'Resume' : 'Pause'}
      </Button>
    </div>
  );
}

export const Resume = meta.story({ render: () => <Winding /> });
