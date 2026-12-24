import { useState } from 'react';

import preview from '../../../.storybook/preview';
import { themes } from '../../../.storybook/themes';
import { Button } from './button';
import { Flask } from './flask';

const meta = preview.meta({
  component: Flask,
  decorators: [themes],
  tags: ['autodocs'],
  title: 'Components/Status/Flask',
});

export const Empty = meta.story({
  args: { contents: { files: false, instructions: false, memories: false } },
});

export const Full = meta.story({
  args: { contents: { files: true, instructions: true, memories: true } },
});

export const Lit = meta.story({
  args: {
    contents: { files: true, instructions: true, memories: true },
    lit: 'files',
  },
});

function Filling() {
  const [contents, setContents] = useState({
    files: false,
    instructions: false,
    memories: false,
  });

  return (
    <div className='flex items-center gap-4'>
      <Flask className='size-10' contents={contents} />
      {(['instructions', 'files', 'memories'] as const).map((name) => (
        <Button
          key={name}
          onClick={() => setContents({ ...contents, [name]: !contents[name] })}
          size='sm'
          variant='outline'
        >
          {name}
        </Button>
      ))}
    </div>
  );
}

export const Fill = meta.story({ render: () => <Filling /> });
