import { useState } from 'react';

import { type Easel, Figure } from '../art/pixel-art';
import { STREET, along, dotted, drawCloud, drawRooms } from '../art/street';
import { microphone, study } from '../art/things';
import { plainOf, rowsOf } from '../blocks';
import { Choices } from './choices';

const LAPS = 2.6;

const labels = [
  { name: 'You', width: 50, x: 3, y: 10 },
  { name: 'Lab', width: 50, x: 60, y: 10 },
  { center: true, name: 'Internet', width: 44, x: 122, y: 17 },
];

const ways = [
  [
    [28, 18],
    [28, 4],
    [118, 4],
    [118, 20],
    [126, 20],
  ],
  [
    [36, 46],
    [74, 46],
  ],
  [
    [36, 46],
    [108, 46],
    [108, 59],
    [144, 59],
    [144, 28],
  ],
] as const;

const colors = ['yellow', 'blue', 'coral'] as const;

function draw(easel: Easel, chosen: number, since: number) {
  const { at, ink, pen, posed, seconds } = easel;

  drawRooms(easel, [
    { lit: chosen === 0, paint: () => undefined },
    { lit: chosen > 0, paint: () => undefined },
  ]);

  drawCloud(pen, ink, 127, 12);
  microphone({ ink, lit: true, pen: at(0, 8), seconds });
  study({ ink, lit: chosen > 0, pen: at(57, 8), seconds });

  const way = ways[chosen] ?? ways[0];
  const color = ink[colors[chosen] ?? 'blue'];

  for (const [index, to] of way.slice(1).entries()) {
    dotted(pen, way[index] ?? to, to, color);
  }

  for (let sound = 0; sound < 3; sound += 1) {
    const lap = posed
      ? 0.3 + sound * 0.25
      : ((seconds - since) / LAPS + sound / 3) % 1;

    const [x, y] = along(way, lap);

    for (const [bar, height] of [3, 7, 5].entries()) {
      pen(x + bar * 2 - 2, y - Math.floor(height / 2), 1, height, color);
    }
  }
}

export function VoicePicture({ source }: { source: string }) {
  const [, , ...rows] = rowsOf(source);

  const [{ chosen, since }, setTrip] = useState({ chosen: 0, since: 0 });

  return (
    <div className='py-2'>
      <Figure
        columns={STREET}
        draw={(easel) => draw(easel, chosen, since)}
        labels={labels}
        rows={64}
      />
      <Choices
        className='min-h-14'
        label='Who turns your voice into text'
        onValueChange={(next) =>
          setTrip({
            chosen: Number(next),
            since: performance.now() / 1_000,
          })
        }
        options={rows.map(([name = '', says = ''], index) => ({
          label: name,
          says: plainOf(says),
          value: String(index),
        }))}
        value={String(chosen)}
      />
    </div>
  );
}
