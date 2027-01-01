import type { Ink } from './ink';
import type { Pen } from './pixel-art';

type Props = { ink: Ink; lit: boolean; pen: Pen; seconds: number };

const flask = [
  '..cccc..',
  '...cc...',
  '...cc...',
  '..cccc..',
  '.bbbyyy.',
  'bbbbbyyy',
  '.bbbbbb.',
];

const cat = ['y.y........', 'yyy........', 'yyyyyyyyyyy', 'yyyyyyyyyyy'];

const wideAwakeCat = ['y.y........', 'yyy..yyyy..', ...cat.slice(2)];

const shelves = [25, 40];

function beat(seconds: number, each: number, steps: number) {
  return Math.floor(seconds / each) % steps;
}

function wave(seconds: number, offset = 0) {
  return Math.sin(seconds + offset);
}

function sprite(
  pen: Pen,
  ink: Ink,
  x: number,
  y: number,
  rows: readonly string[]
) {
  const colors: Record<string, string> = {
    b: ink.blue,
    c: ink.coral,
    y: ink.yellow,
  };

  for (const [line, row] of rows.entries()) {
    for (const [index, letter] of row.split('').entries()) {
      const color = colors[letter];

      if (color) {
        pen(x + index, y + line, 1, 1, color);
      }
    }
  }
}

function desk(pen: Pen, ink: Ink, x: number, y: number, width: number) {
  pen(x, y, width, 2, ink.steel);
  pen(x + 3, y + 2, 2, 42 - y - 2, ink.silver);
  pen(x + width - 6, y + 2, 2, 42 - y - 2, ink.silver);
}

function monitor(pen: Pen, ink: Ink, x: number, y: number) {
  pen(x, y, 22, 15, ink.outline);
  pen(x + 1, y + 1, 20, 13, ink.screen);
  pen(x + 9, y + 15, 4, 2, ink.outline);
  pen(x + 6, y + 17, 10, 1, ink.outline);
}

export function study({ ink, lit, pen, seconds }: Props) {
  pen(45, 32, 2, 6, ink.deepBlue);
  pen(45, 36, 11, 2, ink.deepBlue);
  desk(pen, ink, 8, 30, 40);
  monitor(pen, ink, 17, 12);
  sprite(pen, ink, 24, lit && seconds % 1.6 < 0.25 ? 17 : 18, flask);

  for (const [index, color] of [ink.blue, ink.yellow].entries()) {
    const risen = (seconds * 0.7 + index * 0.5) % 1;

    if (risen < 0.8) {
      pen(27 + index, 17 - Math.floor(risen * 4), 1, 1, color);
    }
  }

  pen(12, 21, 1, 9, ink.steel);
  pen(9, 18, 7, 3, lit ? ink.yellow : ink.silver);
  pen(42, 27, 3, 3, ink.coral);
  pen(45, 28, 1, 1, ink.coral);
}

export function modelTank({ ink, lit, pen, seconds }: Props) {
  pen(0, 36, 15, 2, ink.deepBlue);
  pen(
    Math.floor(((seconds * (lit ? 1.2 : 0.35)) % 1) * 13),
    36,
    2,
    2,
    ink.white
  );
  pen(15, 30, 26, 12, ink.steel);
  pen(17, 32, 22, 8, ink.silver);

  for (const [index, color] of [ink.coral, ink.blue, ink.yellow].entries()) {
    const on = !lit || beat(seconds, 0.25, 3) === index;

    pen(19 + index * 3, 35, 2, 2, on ? color : ink.steel);
  }

  pen(31, 34, 6, 4, ink.screen);
  pen(32 + beat(seconds, lit ? 0.33 : 1.6, 4), 35, 1, 2, ink.outline);
  pen(19, 9, 18, 2, ink.outline);
  pen(20, 11, 16, 19, ink.outline);
  pen(21, 11, 14, 19, ink.glass);

  for (let x = 0; x < 14; x += 1) {
    const top = 15 + Math.round(wave(seconds * (lit ? 4 : 1.2), x * 0.7) * 0.7);

    pen(21 + x, top, 1, 30 - top, ink.blue);

    for (let y = 24 + (x % 2); y < 30; y += 2) {
      pen(21 + x, y, 1, 1, ink.deepBlue);
    }
  }

  for (let bubble = 0; bubble < 4; bubble += 1) {
    const risen = (seconds * (lit ? 0.6 : 0.2) + bubble * 0.27) % 1;
    const size = 1 + (bubble % 2);

    pen(
      23 + ((bubble * 5) % 11),
      28 - Math.floor(risen * 12),
      size,
      size,
      ink.glass
    );
  }
}

export function glassRoom({ ink, lit, pen, seconds }: Props) {
  pen(6, 9, 44, 33, ink.blue);
  pen(7, 10, 42, 32, ink.glass);

  for (let step = 0; step < 9; step += 1) {
    pen(10 + step, 20 - step, 1, 1, ink.white);
    pen(12 + step, 20 - step, 1, 1, ink.white);
  }

  desk(pen, ink, 13, 32, 30);
  monitor(pen, ink, 17, 14);

  const bars = [
    { color: ink.coral, height: 6 },
    { color: ink.blue, height: 9 },
    { color: ink.yellow, height: 4 },
    { color: ink.blue, height: 8 },
  ];

  for (const [index, { color, height }] of bars.entries()) {
    const grown = lit ? 0.55 + 0.45 * wave(seconds * 3, index * 1.3) : 1;
    const tall = Math.max(1, Math.round(height * grown));

    pen(20 + index * 4, 27 - tall, 3, tall, color);
  }

  pen(5, 30, 3, 8, ink.yellow);
  pen(5, 34, 3, 1, ink.deepYellow);
}

export function laptop({ ink, lit, pen, seconds }: Props) {
  desk(pen, ink, 8, 31, 38);
  pen(17, 15, 22, 15, ink.outline);
  pen(18, 16, 20, 13, ink.screen);
  pen(14, 30, 28, 1, ink.outline);
  pen(18, 16, 20, 2, ink.mist);
  pen(19, 16, 1, 1, ink.coral);
  pen(21, 16, 1, 1, ink.yellow);
  pen(23, 16, 1, 1, ink.blue);
  sprite(pen, ink, 24, 20, flask);
  pen(26, 40, 15, 2, ink.silver);

  sprite(
    pen,
    ink,
    28,
    36,
    wave(seconds * (lit ? 3 : 1.3)) > 0 ? wideAwakeCat : cat
  );

  pen(28, 38, 1, 1, ink.deepYellow);
  pen(30, 38, 1, 1, ink.deepYellow);
}

export function microphone({ ink, lit, pen, seconds }: Props) {
  pen(0, 31, 56, 1, ink.steel);
  pen(0, 32, 56, 10, ink.mist);

  for (const x of [18, 37]) {
    pen(x, 33, 1, 9, ink.silver);
  }

  for (const x of [15, 34, 50]) {
    pen(x, 36, 1, 2, ink.steel);
  }

  pen(25, 12, 6, 10, ink.coral);
  pen(26, 11, 4, 12, ink.coral);

  for (let y = 13; y < 22; y += 2) {
    pen(25, y, 6, 1, ink.deepCoral);
  }

  pen(22, 17, 1, 6, ink.outline);
  pen(33, 17, 1, 6, ink.outline);
  pen(23, 23, 1, 1, ink.outline);
  pen(32, 23, 1, 1, ink.outline);
  pen(24, 24, 8, 1, ink.outline);
  pen(27, 25, 2, 5, ink.outline);
  pen(23, 30, 10, 1, ink.outline);

  for (const [index, quiet] of [7, 4, 6, 2].entries()) {
    const loud = Math.abs(wave(seconds * 5, index * 1.1)) * (10 - index);
    const height = lit ? 2 + Math.round(loud) : quiet;
    const top = 18 - Math.floor(height / 2);

    pen(17 - index * 3, top, 2, height, ink.blue);
    pen(37 + index * 3, top, 2, height, ink.blue);
  }
}

export function sofa({ ink, lit, pen, seconds }: Props) {
  pen(8, 25, 40, 12, ink.silver);

  const people = [
    { color: ink.coral, top: 17, x: 13 },
    { color: ink.blue, top: 15, x: 24 },
    { color: ink.yellow, top: 17, x: 35 },
  ];

  for (const [index, { color, top, x }] of people.entries()) {
    const hop = lit
      ? Math.round(Math.max(0, wave(seconds * 5, index * 1.6)) * 2)
      : 0;

    const y = top - hop;

    pen(x + 1, y, 6, 7, color);
    pen(x, y + 1, 8, 5, color);
    pen(x - 1, y + 8, 10, 26 - y, color);
    pen(x + 2, y + 3, 1, 1, ink.outline);
    pen(x + 5, y + 3, 1, 1, ink.outline);
  }

  pen(6, 33, 44, 6, ink.steel);
  pen(5, 29, 4, 10, ink.steel);
  pen(47, 29, 4, 10, ink.steel);
  pen(9, 39, 2, 3, ink.outline);
  pen(45, 39, 2, 3, ink.outline);
}

export function phone({ ink, lit, pen, seconds }: Props) {
  desk(pen, ink, 14, 36, 28);
  pen(21, 11, 14, 25, ink.outline);
  pen(22, 13, 12, 20, ink.screen);
  pen(26, 34, 4, 1, ink.silver);

  for (let app = 0; app < 9; app += 1) {
    const color = { 0: ink.coral, 4: ink.blue, 8: ink.yellow }[app];

    pen(
      23 + (app % 3) * 4,
      15 + Math.floor(app / 3) * 5,
      2,
      2,
      color ?? ink.silver
    );
  }

  const bars = lit ? beat(seconds, 0.25, 4) : 2;

  for (let bar = 0; bar < bars; bar += 1) {
    const height = 7 + bar * 4;

    pen(38 + bar * 4, 19 - bar * 2, 2, height, ink.blue);
    pen(16 - bar * 4, 19 - bar * 2, 2, height, ink.blue);
  }
}

export function pantry({ ink, lit, pen, seconds }: Props) {
  const colors = [ink.coral, ink.blue, ink.yellow];

  for (const [line, shelf] of shelves.entries()) {
    pen(3, shelf, 50, 2, ink.steel);

    for (let place = 0; place < 7; place += 1) {
      const jar = line * 7 + place;
      const hop = lit && beat(seconds, 0.125, 16) === jar ? 1 : 0;
      const x = 4 + place * 7;
      const y = shelf - hop;

      pen(x + 1, y - 10, 4, 1, ink.outline);
      pen(x, y - 9, 6, 9, ink.mist);
      pen(x, y - 6, 6, 6, colors[(jar * 2) % 3] ?? ink.blue);
      pen(x + 1, y - 5, 1, 3, ink.white);
    }
  }
}

function tubeWidth(x: number) {
  if (x > 14) {
    return 6;
  }

  return x > 6 ? 5 : 4;
}

export function telescope({ ink, pen }: Props) {
  for (let step = 0; step < 9; step += 1) {
    const spread = Math.floor(step * 0.6);

    pen(11 - spread, 13 + step, 1, 1, ink.outline);
    pen(13, 13 + step, 1, 1, ink.outline);
    pen(14 + spread, 13 + step, 1, 1, ink.outline);
  }

  const color = (x: number) => {
    if (x > 17) {
      return ink.coral;
    }

    return x === 7 || x === 14 ? ink.outline : ink.blue;
  };

  for (let x = 0; x < 20; x += 1) {
    pen(3 + x, 15 - Math.floor(x * 0.55), 1, tubeWidth(x), color(x));
  }
}

export function roundWindow({ ink, lit, pen, seconds }: Props) {
  for (const [line, size] of [6, 10, 12, 14, 14, 16, 16].entries()) {
    for (const y of [line, 13 - line]) {
      pen(8 - size / 2, y, size, 1, ink.outline);
    }
  }

  for (const [line, size] of [6, 10, 12, 12, 14, 14].entries()) {
    for (const y of [line, 11 - line]) {
      pen(8 - size / 2, 1 + y, size, 1, ink.deepBlue);
    }
  }

  const stars: [number, number][] = [
    [4, 4],
    [10, 3],
    [7, 8],
    [11, 9],
    [4, 10],
  ];

  for (const [index, [x, y]] of stars.entries()) {
    if (!lit || beat(seconds, 0.4, stars.length) !== index) {
      pen(x, y, 1, 1, index === 1 ? ink.yellow : ink.white);
    }
  }
}

export function toolbox({ ink, lit, pen, seconds }: Props) {
  const lift = lit ? Math.round(Math.abs(wave(seconds * 4)) * 2) : 0;

  pen(5, 4 - lift, 8, 1, ink.outline);
  pen(5, 5 - lift, 1, 2, ink.outline);
  pen(12, 5 - lift, 1, 2, ink.outline);
  pen(1, 7 - lift, 16, 3, ink.coral);
  pen(1, 10, 16, 7, ink.coral);
  pen(1, 10, 16, 1, ink.deepCoral);
  pen(7, 9, 4, 3, ink.yellow);
}

export function mailbox({ ink, lit, pen, seconds }: Props) {
  const flag = lit && beat(seconds, 0.33, 2) ? -1 : -3;

  pen(8, 11, 2, 14, ink.steel);
  pen(3, 1, 13, 1, ink.blue);
  pen(2, 2, 15, 9, ink.blue);
  pen(2, 2, 4, 9, ink.deepBlue);
  pen(3, 5, 2, 1, ink.white);
  pen(13, flag, 1, 6, ink.outline);
  pen(14, flag, 3, 3, ink.coral);
}
