import { useState } from 'react';

import type { Ink } from '../art/ink';
import { type Easel, Figure, type Pen } from '../art/pixel-art';
import { STREET, along, drawRooms } from '../art/street';
import { laptop } from '../art/things';
import { Choices } from './choices';
import { files } from './reach';

const WIDTH = 54;

const TRIP = 3.6;

type Act = 'change' | 'command' | 'read';

const acts: readonly { label: string; says: string; value: Act }[] = [
  {
    label: 'Read a file',
    says: 'Lab reads what is in the folder without asking.',
    value: 'read',
  },
  {
    label: 'Change a file',
    says: 'Your Mac shows you the change and asks first.',
    value: 'change',
  },
  {
    label: 'Run a command',
    says: 'Your Mac shows you the command and asks first. It can reach everything you can, not only the folder.',
    value: 'command',
  },
];

const labels = [
  { name: 'Lab', width: 50, x: 3, y: 10 },
  { name: 'The folder', width: 50, x: 58, y: 10 },
  { name: 'The rest of your Mac', width: 53, x: 113, y: 10 },
];

function folder(pen: Pen, ink: Ink) {
  pen(13, 18, 11, 3, ink.deepYellow);
  pen(12, 20, 31, 20, ink.deepYellow);
  pen(17, 15, 9, 10, ink.white);
  pen(19, 17, 5, 1, ink.silver);
  pen(28, 16, 9, 10, ink.white);
  pen(30, 18, 5, 1, ink.blue);
  pen(30, 20, 5, 1, ink.coral);
  pen(12, 24, 31, 16, ink.yellow);
}

function draw(easel: Easel, act: Act, since: number) {
  const { ink, pen, posed, seconds } = easel;
  const now = posed ? 1.3 : (seconds - since) % TRIP;
  const asks = act !== 'read';

  drawRooms(
    easel,
    [
      {
        lit: false,
        paint: (room) => laptop({ ink, lit: false, pen: room, seconds }),
      },
      { lit: true, paint: (room) => folder(room, ink) },
      {
        lit: act === 'command',
        paint: (room) => files(room, ink),
      },
    ],
    WIDTH
  );

  const allowed = now > 1.9;
  const open = !asks || allowed;

  pen(54, 8, 1, 44, ink.outline);
  pen(53, 34, 3, 12, open ? ink.room : ink.coral);
  pen(109, 8, 1, 44, ink.outline);

  if (act === 'command') {
    pen(108, 34, 3, 12, allowed ? ink.room : ink.coral);
  }

  const color = act === 'read' ? ink.blue : ink.coral;
  const far = act === 'command' ? 138 : 78;

  if (act === 'read') {
    const [x, y] = along(
      [
        [78, 40],
        [42, 40],
      ],
      (now % 1.8) / 1.4
    );

    pen(x - 2, y - 2, 6, 7, ink.outline);
    pen(x - 1, y - 1, 4, 5, ink.white);

    return;
  }

  const [x] = allowed
    ? along(
        [
          [48, 40],
          [far, 40],
        ],
        (now - 1.9) / 1.2
      )
    : along(
        [
          [40, 40],
          [48, 40],
        ],
        now / 0.5
      );

  pen(x - 1, 38, 4, 4, color);

  if (!allowed && now > 0.5) {
    pen(22, 14, 30, 17, ink.outline);
    pen(23, 15, 28, 15, ink.screen);
    pen(26, 18, 18, 1, ink.steel);
    pen(26, 20, 13, 1, ink.silver);
    pen(26, 24, 10, 4, now > 1.5 ? ink.deepBlue : ink.blue);
    pen(38, 24, 10, 4, ink.mist);
  }
}

export function FolderPicture() {
  const [{ act, since }, setTrip] = useState<{ act: Act; since: number }>({
    act: 'read',
    since: 0,
  });

  return (
    <div className='py-2'>
      <Figure
        columns={STREET}
        draw={(easel) => draw(easel, act, since)}
        labels={labels}
        rows={60}
      />
      <Choices
        className='min-h-14'
        label='What Lab does on your Mac'
        onValueChange={(next) =>
          setTrip({ act: next, since: performance.now() / 1_000 })
        }
        options={acts}
        value={act}
      />
    </div>
  );
}
