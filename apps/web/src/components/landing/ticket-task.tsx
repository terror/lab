import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { useState } from 'react';

import { Example, ExampleHeader } from './example';

const runs = [
  { day: 'Monday', news: false, text: 'Nothing new' },
  { day: 'Tuesday', news: false, text: 'Nothing new' },
  { day: 'Wednesday', news: false, text: 'Nothing new' },
  { day: 'Thursday', news: true, text: 'On sale. Lab tells you.' },
];

export function TicketTask() {
  const [count, setCount] = useState(1);

  const last = count === runs.length;

  return (
    <Example request='Check for concert tickets every morning. Only tell me when they go on sale.'>
      <ExampleHeader
        note='Every day at 9:00 AM · Only changes'
        title='Concert tickets'
      >
        <Button
          className='h-11'
          onClick={() => setCount(last ? 1 : count + 1)}
          variant='outline'
        >
          {last ? 'Start over' : 'Next day'}
        </Button>
      </ExampleHeader>
      <ol aria-live='polite' className='flex min-h-44 flex-col'>
        {runs.slice(0, count).map(({ day, news, text }) => (
          <li
            key={day}
            className='flex h-11 items-center justify-between gap-3 text-base motion-safe:animate-word-in'
          >
            {day}
            <span
              className={cn(
                'text-right text-sm',
                news ? 'font-medium' : 'text-muted-foreground'
              )}
            >
              {text}
            </span>
          </li>
        ))}
      </ol>
    </Example>
  );
}
