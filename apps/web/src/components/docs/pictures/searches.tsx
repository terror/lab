import { Pills } from '@/components/ui/pills';
import { useState } from 'react';

import type { Ink } from '../art/ink';
import { type Easel, Figure, type Pen } from '../art/pixel-art';
import { STREET, along, dotted, drawRooms } from '../art/street';
import { study, telescope } from '../art/things';
import { rowsOf } from '../blocks';

const TRIP = 4;

const OUT = 1.6;

const WAIT = 2.2;

const labels = [
  { name: 'Lab', width: 50, x: 3, y: 10 },
  { name: 'SearXNG', width: 50, x: 60, y: 10 },
  { name: 'Exa', width: 30, x: 142, y: 15 },
  { name: 'Search', width: 30, x: 142, y: 34 },
  { name: 'engines', width: 30, x: 142, y: 39.5 },
];

const ways = [
  [
    [46, 45],
    [46, 58],
    [122, 58],
    [122, 19],
    [128, 19],
  ],
  [
    [46, 45],
    [118, 45],
    [118, 39],
    [126, 39],
  ],
] as const;

function paper(pen: Pen, ink: Ink, x: number, y: number, long: boolean) {
  const height = long ? 9 : 4;
  const top = Math.round(y) - Math.floor(height / 2);

  pen(x - 4, top - 1, 9, height + 2, ink.outline);
  pen(x - 3, top, 7, height, ink.white);

  for (let line = 1; line < height; line += 2) {
    pen(x - 2, top + line, line % 4 === 1 ? 5 : 3, 1, ink.blue);
  }
}

function lens(pen: Pen, ink: Ink, x: number, y: number) {
  pen(x - 3, y - 4, 6, 6, ink.coral);
  pen(x - 4, y - 3, 8, 4, ink.coral);
  pen(x - 3, y - 3, 6, 4, ink.white);
  pen(x + 3, y + 2, 1, 1, ink.outline);
  pen(x + 4, y + 3, 2, 1, ink.outline);
}

function draw(easel: Easel, chosen: number) {
  const { at, ink, pen, posed, seconds } = easel;
  const own = chosen === 1;

  drawRooms(easel, [
    { lit: false, paint: () => undefined },
    { lit: own, paint: () => undefined },
  ]);

  study({ ink, lit: true, pen: at(0, 8), seconds });

  const unused = {
    ...ink,
    blue: ink.silver,
    coral: ink.silver,
    outline: ink.steel,
    yellow: ink.silver,
  };

  telescope({
    ink: own ? ink : unused,
    lit: own,
    pen: at(72, 27),
    seconds,
  });

  pen(103, 30, 11, 6, own ? ink.lit : ink.room);
  pen(128, 12, 11, 13, own ? ink.silver : ink.blue);
  pen(130, 14, 7, 2, ink.white);
  pen(130, 18, 5, 1, ink.white);
  pen(130, 21, 7, 1, ink.white);

  for (const [index, color] of [
    ink.coral,
    ink.yellow,
    ink.deepBlue,
  ].entries()) {
    pen(
      128 + (index % 2) * 6,
      33 + Math.floor(index / 2) * 6,
      5,
      5,
      own ? color : ink.silver
    );
  }

  const way = ways[chosen] ?? ways[0];

  for (const [index, to] of way.slice(1).entries()) {
    dotted(pen, way[index] ?? to, to, own ? ink.yellow : ink.blue);
  }

  const now = posed ? 0.8 : seconds % TRIP;

  if (now < OUT) {
    const [x, y] = along(way, now / OUT);

    lens(pen, ink, x, y);
  } else if (now > WAIT && now < WAIT + OUT) {
    const [x, y] = along(way, 1 - (now - WAIT) / OUT);

    paper(pen, ink, x, y, !own);
  }
}

export function SearchesPicture({ source }: { source: string }) {
  const [heads = [], , ...rows] = rowsOf(source);
  const [chosen, setChosen] = useState('0');

  return (
    <div className='py-2'>
      <Figure
        columns={STREET}
        draw={(easel) => draw(easel, Number(chosen))}
        labels={labels}
        rows={64}
      />
      <Pills
        className='mt-4 -ml-3'
        label='Who searches'
        onValueChange={setChosen}
        options={heads
          .slice(1)
          .map((name, index) => ({ label: name, value: String(index) }))}
        value={chosen}
      />
      <dl aria-live='polite' className='mt-3 flex flex-col gap-2'>
        {rows.map((row) => (
          <div key={row[0]} className='gap-4 sm:flex'>
            <dt className='w-32 shrink-0 text-muted-foreground'>{row[0]}</dt>
            <dd className='min-w-0'>{row[Number(chosen) + 1]}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
