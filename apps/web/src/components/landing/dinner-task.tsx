import { Button } from '@/components/ui/button';
import { useState } from 'react';

const dishes = [
  { day: 'Mon', text: 'Lentil soup. It uses up the carrots.' },
  { day: 'Tue', text: 'Tacos. Beans in the cupboard, limes on the list.' },
  {
    day: 'Wed',
    text: 'Mushroom risotto. Someone has to stand there and stir.',
  },
  { day: 'Thu', text: 'Leftover risotto. No stirring.' },
  { day: 'Fri', text: 'Pizza. Take the dough out now.' },
];

export function DinnerTask() {
  const [chosen, setChosen] = useState('Mon');

  return (
    <div className='px-4 py-3.5 md:px-4.5 md:py-4'>
      <h4 className='text-base font-medium'>Dinner ideas</h4>
      <p className='text-sm text-muted-foreground'>Every weekday at 5 PM</p>
      <fieldset className='mt-4.5 grid grid-cols-5 gap-1.5'>
        <legend className='sr-only'>Choose a day</legend>
        {dishes.map(({ day }) => (
          <Button
            key={day}
            aria-pressed={day === chosen}
            className='h-11 px-0'
            onClick={() => setChosen(day)}
            variant={day === chosen ? 'default' : 'secondary'}
          >
            {day}
          </Button>
        ))}
      </fieldset>
      <p aria-live='polite' className='mt-5 text-lg/7 text-balance'>
        {dishes.find(({ day }) => day === chosen)?.text}
      </p>
    </div>
  );
}
