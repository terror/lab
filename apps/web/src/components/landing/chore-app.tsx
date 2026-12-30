import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { useState } from 'react';

import { Example, ExampleHeader } from './example';

const jobs = [
  'Water the plants',
  'Take the bins out',
  'Vacuum the stairs',
  'Clean the bath',
];

const people = ['Ana', 'Theo', 'You'];

export function ChoreApp() {
  const [done, setDone] = useState(['Take the bins out']);
  const [week, setWeek] = useState(0);

  return (
    <Example request='Make us a chore chart that swaps every week.'>
      <ExampleHeader title='Chores'>
        <Button
          className='h-11'
          onClick={() => {
            setDone([]);
            setWeek(week + 1);
          }}
          variant='outline'
        >
          Next week
        </Button>
      </ExampleHeader>
      {jobs.map((job, index) => (
        <label
          key={job}
          className='group/job flex h-11 cursor-pointer items-center gap-3 text-base'
        >
          <Checkbox
            checked={done.includes(job)}
            className='size-5'
            onCheckedChange={(checked) =>
              setDone(
                checked ? [...done, job] : done.filter((name) => name !== job)
              )
            }
          />
          <span className='flex-1 group-has-data-checked/job:text-muted-foreground group-has-data-checked/job:line-through'>
            {job}
          </span>
          <span className='text-sm text-muted-foreground'>
            {people[(index + week) % people.length]}
          </span>
        </label>
      ))}
    </Example>
  );
}
