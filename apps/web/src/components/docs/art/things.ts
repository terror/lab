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

function disc(
  pen: Pen,
  x: number,
  y: number,
  half: readonly number[],
  color: string
) {
  for (const [line, width] of half.entries()) {
    for (const row of [line, half.length * 2 - 1 - line]) {
      pen(x - width / 2, y + row, width, 1, color);
    }
  }
}

export function roundWindow({ ink, lit, pen, seconds }: Props) {
  disc(pen, 8, 0, [6, 10, 12, 14, 14, 16, 16], ink.outline);
  disc(pen, 8, 1, [6, 10, 12, 12, 14, 14], ink.deepBlue);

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

export function stairs({ ink, lit, pen, seconds }: Props) {
  pen(33, 11, 14, 19, ink.outline);
  pen(34, 12, 12, 18, ink.blue);
  pen(36, 14, 8, 6, lit ? ink.lit : ink.glass);
  pen(39, 14, 1, 6, ink.outline);
  pen(43, 23, 2, 2, ink.yellow);

  for (let step = 0; step < 6; step += 1) {
    const x = 5 + step * 5;
    const y = 40 - step * 2;

    pen(x, y, 50 - x, 2, step % 2 === 0 ? ink.silver : ink.mist);
    pen(x, y, 5, 1, ink.steel);
  }

  const at = lit ? beat(seconds, 0.35, 6) : 1;
  const hop = lit && seconds % 0.35 < 0.14 ? 2 : 0;

  pen(6 + at * 5, 37 - at * 2 - hop, 3, 3, ink.coral);
}

export function bubbles({ ink, lit, pen, seconds }: Props) {
  pen(5, 12, 27, 11, ink.coral);
  pen(4, 13, 29, 9, ink.coral);
  pen(7, 23, 3, 2, ink.coral);
  pen(8, 15, 20, 1, ink.white);
  pen(8, 18, 13, 1, ink.white);

  pen(20, 27, 27, 10, ink.blue);
  pen(19, 28, 29, 8, ink.blue);
  pen(42, 37, 3, 2, ink.blue);

  for (let dot = 0; dot < 3; dot += 1) {
    const hop = lit && beat(seconds, 0.2, 5) === dot ? 2 : 0;

    pen(27 + dot * 6, 31 - hop, 3, 3, ink.white);
  }
}

export function workbench({ ink, lit, pen, seconds }: Props) {
  desk(pen, ink, 6, 33, 41);
  pen(15, 11, 23, 22, ink.outline);
  pen(16, 12, 21, 20, ink.screen);
  pen(16, 12, 21, 3, ink.mist);
  pen(17, 13, 1, 1, ink.coral);
  pen(19, 13, 1, 1, ink.yellow);

  const done = lit ? beat(seconds, 0.45, 4) : 2;

  for (const [row, color] of [ink.coral, ink.blue, ink.yellow].entries()) {
    const y = 17 + row * 5;

    pen(18, y, 4, 4, ink.silver);
    pen(19, y + 1, 2, 2, row < done ? color : ink.screen);
    pen(24, y + 1, 11 - row * 2, 1, ink.steel);
  }

  pen(8, 28, 5, 5, ink.yellow);
  pen(40, 28, 5, 5, ink.blue);
  pen(41, 24, 4, 4, ink.coral);
}

export function calendar({ ink, lit, pen, seconds }: Props) {
  pen(26, 11, 21, 21, ink.outline);
  pen(27, 12, 19, 19, ink.screen);
  pen(27, 12, 19, 4, ink.coral);
  pen(30, 10, 2, 4, ink.outline);
  pen(41, 10, 2, 4, ink.outline);

  const today = lit ? beat(seconds, 0.25, 12) : 6;

  for (let day = 0; day < 12; day += 1) {
    pen(
      29 + (day % 4) * 4,
      18 + Math.floor(day / 4) * 4,
      3,
      3,
      day === today ? ink.yellow : ink.mist
    );
  }

  pen(5, 32, 19, 10, ink.silver);
  pen(6, 34, 17, 1, ink.steel);
  pen(13, 37, 3, 1, ink.outline);
  disc(pen, 14, 14, [6, 10, 12, 14, 16, 16, 18, 18, 18], ink.outline);
  disc(pen, 14, 15, [6, 10, 12, 14, 14, 16, 16, 16], ink.screen);
  pen(13, 22, 2, 2, ink.outline);

  const hour = lit ? beat(seconds, 0.3, 4) : 0;

  const hands = [
    [13, 17, 1, 5],
    [15, 22, 5, 1],
    [14, 24, 1, 5],
    [8, 23, 5, 1],
  ] as const;

  const [x, y, width, height] = hands[hour] ?? hands[0];

  pen(x, y, width, height, ink.coral);
  pen(13, 19, 1, 3, ink.outline);
}

export function bookcase({ ink, lit, pen, seconds }: Props) {
  pen(7, 10, 38, 32, ink.steel);

  const colors = [ink.coral, ink.blue, ink.yellow, ink.silver, ink.deepBlue];

  for (let shelf = 0; shelf < 3; shelf += 1) {
    const floor = 19 + shelf * 10;

    pen(9, floor - 8, 34, 8, ink.mist);

    for (let book = 0; book < 11; book += 1) {
      const place = shelf * 11 + book;

      if (place % 7 === 5) {
        continue;
      }

      const tall = 5 + ((place * 5) % 3);
      const pulled = lit && beat(seconds, 0.3, 33) === (place * 7) % 33 ? 1 : 0;

      pen(
        10 + book * 3,
        floor - tall - pulled,
        2,
        tall,
        colors[(place * 3) % 5] ?? ink.blue
      );
    }
  }
}

export function sockets({ ink, lit, pen, seconds }: Props) {
  pen(4, 15, 43, 13, ink.silver);
  pen(5, 16, 41, 11, ink.mist);

  const plugs = [ink.coral, ink.blue, ink.yellow, ink.deepBlue];
  const loose = lit ? Math.max(0, 6 - beat(seconds, 0.3, 4) * 3) : 6;

  for (const [index, color] of plugs.entries()) {
    const x = 7 + index * 10;
    const out = index === 3 ? loose : 0;
    const y = 19 + out;

    pen(x, 18, 7, 7, ink.steel);
    pen(x + 2, 20, 1, 3, ink.outline);
    pen(x + 4, 20, 1, 3, ink.outline);

    if (out) {
      pen(x + 2, y - 1, 1, 2, ink.outline);
      pen(x + 4, y - 1, 1, 2, ink.outline);
    }

    pen(x + 1, y + 1, 5, 5, color);
    pen(x + 3, y + 6, 1, 42 - y - 6, color);
  }
}

export function globe({ ink, lit, pen, seconds }: Props) {
  desk(pen, ink, 9, 35, 34);
  pen(20, 33, 12, 2, ink.outline);
  pen(25, 31, 2, 2, ink.outline);
  disc(pen, 26, 11, [6, 10, 14, 16, 16, 18, 18, 20, 20, 20], ink.outline);
  disc(pen, 26, 12, [6, 10, 12, 14, 16, 16, 18, 18, 18], ink.blue);

  const turned = lit ? Math.floor(seconds * 7) : 3;

  const land = [
    [0, 15, 5, 4],
    [3, 19, 4, 3],
    [11, 14, 6, 3],
    [13, 17, 4, 6],
    [20, 21, 6, 3],
    [22, 24, 3, 2],
  ] as const;

  for (const [x, y, width, height] of land) {
    for (let column = 0; column < width; column += 1) {
      const across = (x + column + turned) % 28;

      if (across < 14) {
        pen(19 + across, y, 1, height, ink.yellow);
      }
    }
  }

  pen(21, 14, 3, 1, ink.glass);
}

export function signpost({ ink, lit, pen, seconds }: Props) {
  pen(25, 11, 2, 31, ink.steel);
  pen(21, 40, 10, 2, ink.outline);

  const right = lit && beat(seconds, 0.4, 2) === 0 ? 1 : 0;

  pen(14 + right, 14, 25, 8, ink.blue);
  pen(39 + right, 15, 1, 6, ink.blue);
  pen(40 + right, 16, 1, 4, ink.blue);
  pen(41 + right, 17, 1, 2, ink.blue);
  pen(18 + right, 17, 15, 2, ink.white);

  pen(13 - right, 26, 24, 7, ink.yellow);
  pen(12 - right, 27, 1, 5, ink.yellow);
  pen(11 - right, 28, 1, 3, ink.yellow);
  pen(18 - right, 29, 12, 1, ink.outline);
}

export function keys({ ink, lit, pen, seconds }: Props) {
  pen(5, 13, 42, 5, ink.steel);
  pen(5, 13, 42, 1, ink.silver);

  for (const [index, color] of [
    ink.coral,
    ink.blue,
    ink.yellow,
    ink.silver,
  ].entries()) {
    const swing = lit ? Math.round(wave(seconds * 4, index * 1.4)) : 0;
    const x = 8 + index * 10;

    pen(x + 2, 16, 2, 4, ink.outline);
    pen(x + swing, 19, 6, 6, color);
    pen(x + 2 + swing, 21, 2, 2, ink.room);
    pen(x + 2 + swing * 2, 25, 2, 10, color);
    pen(x + 4 + swing * 2, 30, 2, 1, color);
    pen(x + 4 + swing * 2, 33, 2, 1, color);
  }
}

export function toolbench({ pen, ...props }: Props) {
  const { ink } = props;

  desk(pen, ink, 8, 33, 36);
  pen(36, 14, 2, 10, ink.silver);
  pen(34, 11, 2, 4, ink.silver);
  pen(38, 11, 2, 4, ink.silver);
  pen(12, 11, 2, 12, ink.deepYellow);
  pen(9, 11, 8, 3, ink.steel);

  toolbox({
    ...props,
    pen: (x, y, width, height, color) =>
      pen(17 + x, 16 + y, width, height, color),
  });
}

export function billboard({ ink, lit, pen, seconds }: Props) {
  pen(9, 15, 2, 11, ink.steel);
  pen(0, 1, 20, 14, ink.outline);
  pen(1, 2, 18, 12, ink.screen);
  pen(1, 2, 18, 2, ink.mist);
  pen(2, 2, 1, 1, ink.coral);
  pen(4, 2, 1, 1, ink.yellow);

  for (const [line, width] of [7, 5, 8, 4].entries()) {
    pen(2, 5 + line * 2, width, 1, ink.silver);
  }

  pen(12, 4, 7, 10, lit ? ink.lit : ink.glass);
  pen(13, 6, 4, 2, ink.coral);
  pen(14, 9, 4, 2, lit && beat(seconds, 0.4, 2) ? ink.yellow : ink.blue);
}

export function easel({ ink, pen, seconds }: Props) {
  pen(14, 36, 2, 6, ink.deepYellow);
  pen(36, 36, 2, 6, ink.deepYellow);
  pen(10, 34, 32, 2, ink.deepYellow);
  pen(25, 7, 2, 4, ink.deepYellow);
  pen(12, 10, 28, 24, ink.outline);
  pen(13, 11, 26, 22, ink.glass);
  pen(31, 14, 5, 5, ink.yellow);

  for (let x = 0; x < 26; x += 1) {
    const far = Math.round(5 + Math.sin(x * 0.28) * 4);
    const near = Math.round(4 + Math.sin(x * 0.2 + 3) * 2);

    pen(13 + x, 33 - near - far, 1, far, ink.blue);
    pen(13 + x, 33 - near, 1, near, ink.coral);
  }

  const stroke = Math.floor(seconds * 3) % 9;

  pen(15 + stroke, 15, 2, 1, ink.white);
}

export function map({ ink, pen, seconds }: Props) {
  pen(7, 11, 38, 28, ink.outline);
  pen(8, 12, 36, 26, ink.mist);

  for (let y = 0; y < 26; y += 1) {
    pen(15 + Math.round(Math.sin(y * 0.3) * 3), 12 + y, 5, 1, ink.blue);
  }

  pen(8, 29, 36, 2, ink.white);
  pen(29, 12, 2, 26, ink.white);
  pen(33, 15, 9, 7, ink.silver);
  pen(33, 33, 7, 4, ink.silver);

  const hop = Math.floor(seconds * 2) % 4 === 0 ? 1 : 0;

  pen(26, 17 - hop, 8, 7, ink.coral);
  pen(27, 16 - hop, 6, 9, ink.coral);
  pen(29, 25 - hop, 2, 4, ink.coral);
  pen(29, 19 - hop, 2, 2, ink.white);
}

export function board({ ink, pen, seconds }: Props) {
  pen(8, 11, 36, 29, ink.outline);
  pen(9, 12, 34, 27, ink.screen);
  pen(15, 14, 22, 4, ink.mist);

  const done = Math.floor(seconds / 0.9) % 4;

  pen(11, 21, 14, 16, ink.coral);

  for (let row = 0; row < 3; row += 1) {
    pen(13, 24 + row * 4, 2, 2, row < done ? ink.yellow : ink.white);
    pen(17, 24 + row * 4, 6, 1, ink.white);
  }

  pen(27, 21, 14, 7, ink.blue);
  pen(29, 24, 6, 2, ink.white);
  pen(27, 30, 6, 7, ink.yellow);
  pen(35, 30, 6, 7, ink.silver);
}

export function approval({ ink, pen, seconds }: Props) {
  pen(8, 12, 36, 25, ink.outline);
  pen(9, 13, 34, 23, ink.screen);
  pen(12, 16, 20, 2, ink.steel);
  pen(12, 20, 26, 1, ink.silver);
  pen(12, 23, 18, 1, ink.silver);

  const pressed = seconds % 2.4 > 1.6;

  pen(12, 28, 14, 5, pressed ? ink.deepBlue : ink.blue);
  pen(16, 30, 1, 1, ink.white);
  pen(17, 31, 1, 1, ink.white);
  pen(18, 30, 1, 1, ink.white);
  pen(19, 29, 1, 1, ink.white);
  pen(28, 28, 11, 5, ink.mist);

  const near = pressed ? 0 : 2;

  pen(21 + near, 31 + near, 2, 7, ink.outline);
  pen(23 + near, 33 + near, 2, 4, ink.outline);
  pen(25 + near, 35 + near, 2, 2, ink.outline);
}
