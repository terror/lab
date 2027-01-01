import { Pills } from '@/components/ui/pills';
import { useState } from 'react';

import { PixelArt } from '../art/pixel-art';
import { rowsOf } from '../blocks';
import { Markdown } from '../prose';

function Window({ lit }: { lit: boolean }) {
  return (
    <PixelArt
      cell={2}
      className='mt-0.5 shrink-0'
      columns={12}
      draw={({ ink, pen }) => {
        pen(0, 0, 12, 12, ink.outline);
        pen(1, 1, 10, 10, lit ? ink.yellow : ink.mist);
        pen(5, 1, 2, 10, ink.outline);
        pen(1, 5, 10, 2, ink.outline);
      }}
      rows={12}
    />
  );
}

export function CasesPicture({ source }: { source: string }) {
  const [heads = [], , ...rows] = rowsOf(source);
  const [label = '', ...cases] = heads;
  const [picked, setPicked] = useState('0');
  const column = Number(picked) + 1;

  return (
    <div className='py-2'>
      <Pills
        className='-ml-3 flex-wrap'
        label={label}
        onValueChange={setPicked}
        options={cases.map((name, index) => ({
          label: name,
          value: String(index),
        }))}
        value={picked}
      />
      <ul aria-live='polite' className='mt-4 flex flex-col gap-3.5'>
        {rows.map((row) => {
          const [name = ''] = row;
          const says = row[column] ?? '';

          return (
            <li key={name} className='flex gap-4'>
              <Window lit={!/^(?:No|Nobody|Not)\b/.test(says)} />
              <div className='grid min-w-0 flex-1 gap-x-6 sm:grid-cols-2'>
                <span className='font-medium'>{name}</span>
                <div className='text-muted-foreground'>
                  <Markdown>{says}</Markdown>
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
