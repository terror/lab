import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { useState } from 'react';

import { Example, ExampleHeader } from './example';

const memories = [
  'Ana doesn’t eat meat',
  'The cat is called Biscuit',
  'Bins go out on Thursday',
  'Theo is learning the cello',
];

export function Memories() {
  const [forgotten, setForgotten] = useState<string[]>([]);

  return (
    <Example request='Remember that Ana doesn’t eat meat.'>
      <ExampleHeader title='Memory' />
      <ul className='flex flex-col'>
        {memories.map((memory) => {
          const gone = forgotten.includes(memory);

          return (
            <li
              key={memory}
              className='flex h-11 items-center justify-between gap-3 text-base'
            >
              <span
                className={cn(
                  'min-w-0 truncate',
                  gone && 'text-muted-foreground line-through'
                )}
              >
                {memory}
              </span>
              <Button
                aria-label={`${gone ? 'Undo forgetting' : 'Forget'} “${memory}”`}
                className='-mr-2.5 h-11'
                onClick={() =>
                  setForgotten(
                    gone
                      ? forgotten.filter((text) => text !== memory)
                      : [...forgotten, memory]
                  )
                }
                variant='quiet'
              >
                {gone ? 'Undo' : 'Forget'}
              </Button>
            </li>
          );
        })}
      </ul>
    </Example>
  );
}
