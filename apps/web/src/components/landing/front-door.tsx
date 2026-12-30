import { BenchPicture } from '@/components/ui/bench-picture';
import { useState } from 'react';

import { Note } from './shelf';
import { Thing } from './thing';

export function FrontDoor() {
  const [open, setOpen] = useState(false);

  return (
    <>
      <Thing
        className='w-24'
        label='Knock'
        onPress={() => setOpen(!open)}
        pressed={open}
      >
        <BenchPicture name={open ? 'open' : 'door'} />
      </Thing>
      <Note>
        <p className='text-muted-foreground'>
          {open ? 'Yes, if your Google account is invited' : 'Can I get in?'}
        </p>
      </Note>
    </>
  );
}
