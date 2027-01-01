import { useState } from 'react';

import type { Ink } from '../art/ink';
import { type Easel, Figure, type Pen } from '../art/pixel-art';
import { STREET, along, dotted, drawRooms } from '../art/street';
import { study } from '../art/things';
import { plainOf, rowsOf } from '../blocks';
import { Choices } from './choices';

const DOOR = 57;

const labels = [
  { name: 'Lab', width: 50, x: 3, y: 10 },
  { center: true, name: 'Your phone', width: 36, x: 83, y: 14 },
  { center: true, name: 'Someone else', width: 44, x: 124, y: 14 },
];

function person(pen: Pen, ink: Ink, x: number, color: string) {
  pen(x + 1, 27, 6, 7, color);
  pen(x, 28, 8, 5, color);
  pen(x - 1, 35, 10, 17, color);
  pen(x + 1, 30, 1, 1, ink.outline);
  pen(x + 4, 30, 1, 1, ink.outline);
}

function door(pen: Pen, ink: Ink, chosen: number) {
  pen(DOOR, 30, 2, 22, chosen === 2 ? ink.yellow : ink.outline);

  if (chosen === 2) {
    pen(DOOR + 2, 30, 1, 22, ink.deepYellow);
  }
}

function draw(easel: Easel, chosen: number) {
  const { at, ink, pen, posed, seconds } = easel;

  drawRooms(easel, [
    {
      lit: true,
      paint: (room) => study({ ink, lit: true, pen: room, seconds }),
    },
  ]);

  pen(50, 38, 7, 12, ink.lit);
  pen(DOOR - 1, 7, 2, 46, ink.wall);
  door(pen, ink, chosen);

  const inside = chosen > 0;

  person(pen, ink, 97, ink.blue);
  person(pen, ink, 142, ink.silver);

  const held = at(91, 36);

  held(0, 0, 6, 10, ink.outline);
  held(1, 1, 4, 7, inside ? ink.yellow : ink.screen);

  const lap = posed ? 0.5 : (seconds * 0.45) % 1;

  if (!inside) {
    return;
  }

  const way =
    chosen === 1
      ? ([
          [94, 47],
          [94, 58],
          [66, 58],
          [66, 44],
          [60, 44],
        ] as const)
      : ([
          [90, 40],
          [60, 40],
        ] as const);

  for (const [index, to] of way.slice(1).entries()) {
    dotted(pen, way[index] ?? to, to, ink.blue);
  }

  const [x, y] = along(way, lap);

  pen(x - 1, y - 1, 3, 3, ink.blue);

  if (chosen === 2) {
    const outside = [
      [147, 54],
      [147, 59],
      [64, 59],
      [64, 47],
    ] as const;

    for (const [index, to] of outside.slice(1).entries()) {
      dotted(pen, outside[index] ?? to, to, ink.coral);
    }

    const [far, low] = along(outside, Math.min(1, lap * 1.4));

    pen(far - 1, low - 1, 3, 3, ink.coral);
    pen(61, 44, 1, 7, ink.coral);
  }
}

export function DoorsPicture({ source }: { source: string }) {
  const [, , ...rows] = rowsOf(source);
  const [chosen, setChosen] = useState('0');

  return (
    <div className='py-2'>
      <Figure
        columns={STREET}
        draw={(easel) => draw(easel, Number(chosen))}
        labels={labels}
        rows={64}
      />
      <Choices
        className='min-h-14'
        label='How people reach Lab'
        onValueChange={setChosen}
        options={rows.map(([name = '', says = ''], index) => ({
          label: name,
          says: plainOf(says),
          value: String(index),
        }))}
        value={chosen}
      />
    </div>
  );
}
