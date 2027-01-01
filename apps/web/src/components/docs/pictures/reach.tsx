import { useState } from 'react';

import type { Ink } from '../art/ink';
import { type Easel, Figure, type Pen } from '../art/pixel-art';
import { STREET, dotted, drawRooms } from '../art/street';
import { glassRoom } from '../art/things';
import { Choices } from './choices';

type Setting = 'ask' | 'full' | 'none';

const settings: readonly { label: string; says: string; value: Setting }[] = [
  {
    label: 'Ask first',
    says: 'Lab can download packages, and code from GitHub. It asks you before a command reaches any other site.',
    value: 'ask',
  },
  {
    label: 'Full',
    says: 'Lab can reach any site on the internet.',
    value: 'full',
  },
  {
    label: 'None',
    says: 'Lab can’t reach anything on the internet.',
    value: 'none',
  },
];

const labels = [
  { name: 'Your files', width: 50, x: 3, y: 9.5 },
  { name: 'Lab’s computer', width: 54, x: 59, y: 9.5 },
  { name: 'Packages', width: 34, x: 134, y: 12 },
  { name: 'GitHub', width: 34, x: 134, y: 25 },
  { name: 'Other sites', width: 34, x: 134, y: 38 },
];

export function files(pen: Pen, ink: Ink) {
  pen(7, 16, 18, 26, ink.steel);
  pen(10, 13, 5, 3, ink.yellow);

  for (const y of [18, 26, 34]) {
    pen(9, y, 14, 6, ink.silver);
    pen(14, y + 2, 4, 1, ink.outline);
  }

  pen(30, 32, 20, 2, ink.steel);
  pen(32, 34, 2, 8, ink.silver);
  pen(46, 34, 2, 8, ink.silver);
  pen(33, 22, 14, 10, ink.outline);
  pen(34, 23, 12, 8, ink.screen);
  pen(36, 28, 3, 2, ink.blue);
  pen(39, 26, 4, 4, ink.coral);
  pen(42, 24, 2, 2, ink.yellow);
}

function parcel(pen: Pen, ink: Ink) {
  pen(0, 0, 9, 9, ink.yellow);
  pen(0, 0, 9, 2, ink.deepYellow);
  pen(4, 0, 1, 5, ink.deepYellow);
}

function branches(pen: Pen, ink: Ink) {
  pen(1, 0, 2, 9, ink.outline);
  pen(6, 0, 2, 4, ink.outline);
  pen(3, 4, 5, 1, ink.outline);
  pen(0, -1, 4, 3, ink.coral);
  pen(5, -1, 4, 3, ink.blue);
  pen(0, 7, 4, 3, ink.yellow);
}

function globe(pen: Pen, ink: Ink) {
  pen(1, 0, 7, 9, ink.blue);
  pen(0, 1, 9, 7, ink.blue);
  pen(4, 0, 1, 9, ink.deepBlue);
  pen(0, 4, 9, 1, ink.deepBlue);
}

const places = [
  { asks: false, thing: parcel, y: 14 },
  { asks: false, thing: branches, y: 27 },
  { asks: true, thing: globe, y: 40 },
];

function gateFor(setting: Setting, asks: boolean) {
  if (setting === 'ask') {
    return asks ? 'asks' : 'open';
  }

  return setting === 'full' ? 'open' : 'shut';
}

function draw(easel: Easel, setting: Setting) {
  const { at, ink, pen, seconds } = easel;

  drawRooms(easel, [
    { lit: false, paint: (room) => files(room, ink) },
    {
      lit: true,
      paint: (room) => glassRoom({ ink, lit: true, pen: room, seconds }),
    },
  ]);

  pen(56, 8, 1, 44, ink.outline);
  pen(113, 7, 2, 46, ink.outline);

  const unused = {
    ...ink,
    blue: ink.silver,
    coral: ink.silver,
    deepBlue: ink.steel,
    deepYellow: ink.steel,
    outline: ink.silver,
    yellow: ink.silver,
  };

  for (const [index, { asks, thing, y }] of places.entries()) {
    const gate = gateFor(setting, asks);
    const trip = (seconds * 0.55 + index * 0.31) % 1;

    thing(at(123, y - 4), gate === 'open' ? ink : unused);

    if (gate === 'open') {
      const back = trip > 0.5;
      const progress = back ? 2 - trip * 2 : trip * 2;

      pen(112, y - 4, 4, 9, ink.outline);
      pen(112, y - 3, 4, 7, ink.room);
      dotted(pen, [107, y], [120, y], ink.blue);
      pen(104 + progress * 16, y - 1, 3, 3, back ? ink.yellow : ink.blue);
    }

    if (gate === 'asks') {
      pen(112, y - 3, 4, 7, ink.coral);
      pen(104 + Math.min(1, trip * 3) * 5, y - 1, 3, 3, ink.coral);
    }

    if (gate === 'shut') {
      pen(112, y - 3, 4, 7, ink.outline);
    }
  }
}

export function ReachPicture() {
  const [setting, setSetting] = useState<Setting>('ask');

  return (
    <div className='py-2'>
      <Figure
        columns={STREET}
        draw={(easel) => draw(easel, setting)}
        labels={labels}
        rows={60}
      />
      <Choices
        className='min-h-21 sm:min-h-14'
        label='What Lab’s computer can reach'
        onValueChange={setSetting}
        options={settings}
        value={setting}
      />
    </div>
  );
}
