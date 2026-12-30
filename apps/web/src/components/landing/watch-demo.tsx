import { Button } from '@/components/ui/button';
import { NightSky } from '@/components/ui/night-sky';
import { useMoment } from '@/lib/feel/moment';
import { cn } from '@/lib/utils';
import { useEffect, useState } from 'react';

import { DemoCard } from './demo-card';

const days = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
];

const COMET_DAY = 4;

export function WatchDemo({ arrived }: { arrived: boolean }) {
  const passes = useMoment('landing.watch').on;
  const [chosen, setChosen] = useState(COMET_DAY);
  const [passing, setPassing] = useState(false);
  const [seen, setSeen] = useState(arrived);

  if (seen !== arrived) {
    setSeen(arrived);
    setPassing(arrived && passes);
    setChosen(arrived && passes ? 0 : chosen);
  }

  const day = passing && !passes ? COMET_DAY : chosen;
  const waits = passing && day < COMET_DAY;

  useEffect(() => {
    if (!waits) {
      return undefined;
    }

    const timer = window.setTimeout(
      () => setChosen(day + 1),
      day === 0 ? 900 : 700
    );

    return () => window.clearTimeout(timer);
  }, [day, waits]);

  const comet = day === COMET_DAY;

  return (
    <DemoCard detail='Every day at 6 PM' label='Only wake me for a comet'>
      <NightSky className='mt-3.5 md:mt-4' comet={comet} night={day} />
      <fieldset className='grid grid-cols-7 px-2 pt-2.5 md:px-3.5 md:pt-3'>
        <legend className='sr-only'>Choose a day</legend>
        {days.map((name, index) => (
          <Button
            key={name}
            aria-pressed={index === day}
            className='h-11 px-0 aria-pressed:bg-background aria-pressed:text-foreground dark:aria-pressed:bg-muted'
            onClick={() => {
              setPassing(false);
              setChosen(index);
            }}
            variant='quiet'
          >
            {name.slice(0, 3)}
          </Button>
        ))}
      </fieldset>
      <p
        className={cn(
          'min-h-19.5 px-4 pt-2.5 pb-4 text-pretty md:min-h-15 md:px-5 md:pt-3 md:pb-5',
          !comet && 'text-muted-foreground'
        )}
      >
        {comet
          ? 'There’s a comet tonight. Look west, low down, from about 9 PM.'
          : `${days[day]}, 6 PM. Nothing new, so I sent nothing.`}
      </p>
    </DemoCard>
  );
}
