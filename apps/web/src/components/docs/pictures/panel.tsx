import { useState } from 'react';

import { type Easel, Figure } from '../art/pixel-art';
import { STREET, along } from '../art/street';
import { itemsOf, plainOf } from '../blocks';
import { Choices } from './choices';

const TRIP = 3.4;

const MARKED = 0.7;

const LANDED = 1.8;

const labels = [
  { name: 'Any page', width: 60, x: 7, y: 12 },
  { name: 'Lab', width: 30, x: 119, y: 12 },
];

const lines = [44, 62, 58, 64, 40];

function draw(easel: Easel, chosen: number, since: number) {
  const { ink, pen, posed, seconds } = easel;
  const now = posed ? 2.4 : (seconds - since) % TRIP;
  const color = [ink.blue, ink.coral, ink.yellow][chosen] ?? ink.blue;

  pen(0, 0, STREET, 72, ink.outline);
  pen(1, 1, STREET - 2, 70, ink.screen);
  pen(1, 1, STREET - 2, 7, ink.mist);

  for (const [index, dot] of [ink.coral, ink.yellow, ink.blue].entries()) {
    pen(4 + index * 4, 3, 2, 2, dot);
  }

  pen(30, 3, 70, 3, ink.screen);
  pen(112, 8, 55, 63, ink.room);
  pen(111, 8, 1, 63, ink.outline);

  for (const [index, width] of lines.entries()) {
    const marked =
      now > 0.2 && (chosen === 0 || (chosen === 2 && index > 0 && index < 3));

    const y = 24 + index * 5;

    if (marked) {
      pen(6, y - 1, width + 2, 4, color);
    }

    pen(7, y, width, 2, marked ? ink.white : ink.silver);
  }

  pen(7, 51, 40, 15, ink.glass);
  pen(37, 54, 4, 4, ink.yellow);
  pen(7, 61, 40, 5, ink.blue);

  if (chosen === 1 && now > 0.2) {
    pen(3, 10, 106, 1, color);
    pen(3, 68, 106, 1, color);
    pen(3, 10, 1, 59, color);
    pen(108, 10, 1, 59, color);
  }

  pen(116, 47, 47, 20, ink.outline);
  pen(117, 48, 45, 18, ink.screen);
  pen(154, 58, 6, 6, ink.blue);
  pen(156, 60, 2, 1, ink.white);

  if (now > MARKED) {
    const [x, y] = along(
      [
        [60, 32],
        [120, 32],
        [120, 50],
      ],
      (now - MARKED) / (LANDED - MARKED)
    );

    pen(x, y, 20, 7, color);
    pen(x + 2, y + 2, 3, 3, ink.white);
    pen(x + 7, y + 3, 10, 1, ink.white);
  }

  if (now > LANDED + 0.3) {
    pen(119, 61, Math.min(26, Math.floor((now - LANDED) * 26)), 1, ink.steel);
  }
}

export function PanelPicture({ source }: { source: string }) {
  const [{ chosen, since }, setTrip] = useState({ chosen: 0, since: 0 });

  return (
    <div className='py-2'>
      <Figure
        columns={STREET}
        draw={(easel) => draw(easel, chosen, since)}
        labels={labels}
        rows={72}
      />
      <Choices
        className='min-h-14'
        label='What to add to your message'
        onValueChange={(next) =>
          setTrip({
            chosen: Number(next),
            since: performance.now() / 1_000,
          })
        }
        options={itemsOf(source).map(({ line, name }, index) => ({
          label: name,
          says: plainOf(line),
          value: String(index),
        }))}
        value={String(chosen)}
      />
    </div>
  );
}
