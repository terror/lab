import { BenchPicture } from '@/components/ui/bench-picture';
import { useState } from 'react';

import { reach } from './reach';
import { Say } from './say';
import { Shelf } from './shelf';
import { Thing } from './thing';

export function WithinReach() {
  const [chosen, setChosen] = useState('Web');

  return (
    <Shelf narrow='left' wide='left'>
      <Say className='bench:pb-32' title='Within reach'>
        <p aria-live='polite' className='min-h-26 md:min-h-28'>
          {reach.find(({ label }) => label === chosen)?.text}
        </p>
      </Say>
      <div
        className='@container flex w-full max-w-130 items-end justify-between bench:mt-auto'
        data-slot='stand'
      >
        {reach.map(({ label, picture }) => (
          <Thing
            key={label}
            className='w-11 group-aria-pressed/button:-translate-y-2 @xs:w-14 @md:w-20'
            label={label}
            labelClassName='text-xs/4 md:text-sm/5'
            onPress={() => setChosen(label)}
            pressed={label === chosen}
          >
            <BenchPicture name={picture} />
          </Thing>
        ))}
      </div>
    </Shelf>
  );
}
