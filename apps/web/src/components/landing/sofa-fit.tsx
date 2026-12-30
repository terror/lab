import { Slider } from '@/components/ui/slider';
import { Sofa } from '@/components/ui/sofa';
import { useState } from 'react';

const SOFA_CM = 80;

const SCALE = 1.2;

function fitOf(doorway: number) {
  if (doorway > SOFA_CM) {
    return `Fits, ${doorway - SOFA_CM} cm to spare`;
  }

  return doorway === SOFA_CM
    ? 'Fits exactly. Breathe in.'
    : `Stuck, by ${SOFA_CM - doorway} cm`;
}

export function SofaFit() {
  const [doorway, setDoorway] = useState(84);

  const fit = fitOf(doorway);

  return (
    <div className='p-4'>
      <h2 className='text-base font-semibold tracking-tight'>Will it fit</h2>
      <div className='relative mt-2 h-28 border-b-2'>
        <div
          className='absolute bottom-0 left-1/2 box-content h-25 -translate-x-1/2 border-6 border-b-0'
          style={{ width: doorway * SCALE }}
        />
        <Sofa className='absolute bottom-0 left-1/2 h-13.5 w-24 -translate-x-1/2' />
      </div>
      <Slider
        className='h-11 w-full'
        label='Doorway width in centimetres'
        max={95}
        min={70}
        onValueChange={([next = doorway]) => setDoorway(next)}
        value={[doorway]}
        valueText={`${doorway} cm. ${fit}`}
      />
      <div className='flex items-baseline justify-between gap-3 text-sm'>
        <p className='font-medium'>{fit}</p>
        <p className='text-muted-foreground tabular-nums'>
          Doorway {doorway} cm
        </p>
      </div>
    </div>
  );
}
