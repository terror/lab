import { BellJar } from '@/components/ui/bell-jar';
import { DayCard } from '@/components/ui/day-card';
import { useMoment } from '@/lib/feel/moment';
import { useState } from 'react';

import { Note } from './shelf';
import { Thing } from './thing';

const days = ['Tue', 'Wed', 'Thu'] as const;

export function TicketWatch() {
  const rings = useMoment('landing.ring').on;
  const [day, setDay] = useState<(typeof days)[number]>('Tue');

  const news = day === 'Thu';

  return (
    <>
      <Thing
        className='h-26 w-24'
        label='Next day'
        onPress={() =>
          setDay(days[(days.indexOf(day) + 1) % days.length] ?? 'Tue')
        }
      >
        <DayCard day={day} />
      </Thing>
      <Thing className='w-30' label='The bell'>
        <BellJar open={news} ringing={news && rings} />
      </Thing>
      <Note>
        <p className='text-sm text-muted-foreground'>
          “Tell me when tickets go on sale”
        </p>
        <p className='mt-1 font-medium'>
          {news ? 'Tickets are on sale from today' : 'No news, so no message'}
        </p>
      </Note>
    </>
  );
}
