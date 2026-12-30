import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { useState } from 'react';

const jobs = [
  'Water the plants',
  'Take the bins out',
  'Vacuum the stairs',
  'Clean the bath',
];

const people = ['Ana', 'Theo', 'You'];

export function Chores() {
  const [done, setDone] = useState(['Take the bins out']);
  const [week, setWeek] = useState(0);

  return (
    <div className='px-2 pt-1.5 pb-2'>
      <div className='flex min-h-12 items-center justify-between gap-3 pl-2.5'>
        <h2 className='text-base font-semibold tracking-tight'>Chores</h2>
        <Button
          className='h-11'
          onClick={() => {
            setDone([]);
            setWeek(week + 1);
          }}
          variant='quiet'
        >
          Next week
        </Button>
      </div>
      {jobs.map((job, index) => (
        <label
          key={job}
          className='group/job flex h-11 cursor-pointer items-center gap-3 rounded-control px-2.5 text-base hover:bg-muted'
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
    </div>
  );
}
