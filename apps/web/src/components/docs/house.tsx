import { useMediaQuery } from '@/lib/media';
import { cn } from '@/lib/utils';
import type { Page } from '@lab/protocol/docs';
import { Link } from '@tanstack/react-router';
import { useState } from 'react';

import { type Easel, PixelArt } from './art/pixel-art';
import {
  billboard,
  bookcase,
  bubbles,
  calendar,
  glassRoom,
  globe,
  keys,
  laptop,
  mailbox,
  microphone,
  modelTank,
  pantry,
  phone,
  roundWindow,
  signpost,
  sockets,
  sofa,
  stairs,
  study,
  telescope,
  toolbench,
  workbench,
} from './art/things';

const ROOM = 44;

const ATTIC = 32;

const RIDGE = 3;

const BAND = 13;

const SHIFT = 3;

const starts = ['using/first-steps', 'start/install'];

const upstairs = {
  'using/first-steps': stairs,
  'using/chat': bubbles,
  'using/apps': workbench,
  'using/schedules': calendar,
  'using/sharing': sofa,
  'using/memory': bookcase,
  'using/phone': phone,
  'start/mac': laptop,
};

const around = {
  'start/browser': billboard,
  'using/connectors': mailbox,
};

const basement = {
  'start/install': study,
  'start/local-models': modelTank,
  'start/services': sockets,
  'start/search': globe,
  'start/computer': glassRoom,
  'start/dictation': microphone,
  'running/address': signpost,
  'running/people': keys,
  'running/backups': pantry,
  'running/problems': toolbench,
};

const ATTIC_PAGE = 'using/finding';

const all = new Set([
  ATTIC_PAGE,
  ...Object.keys(upstairs),
  ...Object.keys(around),
  ...Object.keys(basement),
]);

type Box = { height: number; width: number; x: number; y: number };

type Thing = typeof study;

type Spot = {
  box: Box;
  kind: 'attic' | 'outside' | 'room';
  path: string;
  thing: Thing;
  x: number;
  y: number;
};

function floors(
  things: Record<string, Thing>,
  {
    across,
    left,
    top,
    width,
  }: {
    across: number;
    left: number;
    top: number;
    width: number;
  }
) {
  return Object.entries(things).map(([path, thing], index): Spot => {
    const x = left + 1 + (index % across) * (width + 1);
    const y = top + 1 + Math.floor(index / across) * (ROOM + 1);

    return {
      box: { height: ROOM, width, x, y },
      kind: 'room',
      path,
      thing,
      x: x - SHIFT,
      y,
    };
  });
}

function moved(thing: Thing, left: number, top: number): Thing {
  return ({ pen, ...props }) =>
    thing({
      ...props,
      pen: (x, y, width, height, color) =>
        pen(left + x, top + y, width, height, color),
    });
}

function planFor(narrow: boolean) {
  const side = narrow ? 2 : 21;
  const above = narrow ? 14 : 0;
  const columns = narrow ? 111 : 255;
  const attic = above + ATTIC;

  const rooms = floors(
    narrow
      ? {
          ...upstairs,
          'start/browser': moved(billboard, 19, 16),
          'using/connectors': moved(mailbox, 19, 17),
        }
      : upstairs,
    { across: narrow ? 2 : 4, left: side, top: attic, width: 52 }
  );

  const ground = attic + (narrow ? 5 : 2) * (ROOM + 1) + 1;
  const deep = narrow ? 2 : 5;
  const below = narrow ? 52 : 49;

  const cellar = {
    width: deep * (below + 1) + 1,
    x: Math.floor((columns - deep * (below + 1) - 1) / 2),
    y: ground + BAND,
  };

  const end = cellar.y + (10 / deep) * (ROOM + 1) + 1;
  const middle = columns / 2;

  const outside: Spot[] = narrow
    ? []
    : [
        {
          box: { height: 44, width: side, x: 0, y: ground - 42 },
          kind: 'outside',
          path: 'start/browser',
          thing: billboard,
          x: 0,
          y: ground - 25,
        },
        {
          box: { height: 48, width: side, x: columns - side, y: ground - 46 },
          kind: 'outside',
          path: 'using/connectors',
          thing: mailbox,
          x: columns - 19,
          y: ground - 25,
        },
      ];

  return {
    above,
    attic,
    cellar,
    columns,
    end,
    ground,
    house: columns - side * 2,
    narrow,
    rows: end + 4,
    side,
    slope: narrow ? 0.62 : 1.5,
    spots: [
      {
        box: {
          height: ATTIC - 4,
          width: narrow ? 50 : 90,
          x: middle - (narrow ? 29 : 38),
          y: above + 4,
        },
        kind: 'attic' as const,
        path: ATTIC_PAGE,
        thing: telescope,
        x: middle - (narrow ? 27 : 36),
        y: above + (narrow ? 10 : 9),
      },
      ...rooms,
      ...outside,
      ...floors(basement, {
        across: deep,
        left: cellar.x,
        top: cellar.y,
        width: below,
      }),
    ] satisfies Spot[],
    window: middle + (narrow ? 9 : 20),
  };
}

type Plan = ReturnType<typeof planFor>;

const wide = planFor(false);

const narrow = planFor(true);

function drawRoof({ at, ink, pen, seconds }: Easel, plan: Plan, lit: boolean) {
  const { above, columns, house, side, slope } = plan;

  const left = (y: number) => Math.round(side + (ATTIC - y) * slope);

  const span = (y: number, inset: number, color: string) =>
    pen(left(y) + inset, above + y, columns - (left(y) + inset) * 2, 1, color);

  if (!plan.narrow) {
    pen(side + house - 34, 0, 7, 20, ink.wall);
    pen(side + house - 35, 0, 9, 2, ink.outline);
  }

  for (let y = RIDGE; y < ATTIC; y += 1) {
    span(y, 0, ink.wall);

    if (y > RIDGE + 2) {
      span(y, 4, lit ? ink.lit : ink.room);
    }

    for (const x of [left(y), columns - left(y)]) {
      pen(x - 2, above + y - 1, 4, 2, ink.edge);
      pen(x - 1, above + y, 2, 1, ink.snow);
    }
  }

  const ridge = columns - left(RIDGE) * 2 + 2;

  pen(left(RIDGE) - 1, above + RIDGE - 2, ridge, 1, ink.edge);
  pen(left(RIDGE) - 1, above + RIDGE - 1, ridge, 2, ink.snow);
  roundWindow({ ink, lit, pen: at(plan.window, above + 10), seconds });
}

function drawEarth({ ink, pen }: Easel, plan: Plan) {
  const { cellar, columns, ground, rows, side } = plan;

  pen(0, ground + 4, columns, rows - ground - 4, ink.earth);

  for (let pebble = 0; pebble < columns / 4; pebble += 1) {
    pen(
      (pebble * 37) % columns,
      ground + 4 + ((pebble * 23) % (rows - ground - 6)),
      1 + (pebble % 3),
      1 + (pebble % 2),
      ink.pebble
    );
  }

  for (let x = 0; x < columns; x += 1) {
    const under = x >= side && x < columns - side;

    const drift = Math.round(
      Math.sin(x * 0.09) * 1.1 + Math.sin(x * 0.031 + 2) * 1.2
    );

    const y = ground + (under ? 0 : 1 + drift);

    pen(x, y, 1, ground + 4 - y, ink.earth);
    pen(x, y, 1, x % 5 < 2 ? 4 : 3, ink.snow);
    pen(x, y, 1, 1, ink.edge);
  }

  pen(cellar.x, cellar.y, cellar.width, plan.end - cellar.y, ink.wall);
}

function draw(easel: Easel, plan: Plan, open: readonly string[]) {
  const { at, clip, ink, pen, seconds } = easel;

  drawRoof(easel, plan, open.includes(ATTIC_PAGE));
  drawEarth(easel, plan);
  pen(plan.side, plan.attic, plan.house, plan.ground - plan.attic, ink.wall);

  for (const { box, kind, path, thing, x, y } of plan.spots) {
    const lit = open.includes(path);
    const busy = lit || path === 'start/local-models';

    const paint = () =>
      thing({ ink, lit, pen: at(x, y), seconds: busy ? seconds : 1 });

    if (kind === 'room') {
      pen(box.x, box.y, box.width, box.height, lit ? ink.lit : ink.room);
      pen(box.x, box.y + box.height - 2, box.width, 2, ink.floor);
      clip(box.x, box.y, box.width, box.height, paint);
    } else {
      paint();
    }
  }
}

export function hasRoom({ path }: Page) {
  return all.has(path);
}

const places: Record<Spot['kind'], string> = {
  attic: 'px-2 pt-1.5 tracking-tight whitespace-nowrap bench:px-3 bench:pt-2',
  outside: 'px-0.5 text-center text-balance',
  room: 'px-2 pt-1.5 tracking-tighter whitespace-nowrap bench:px-2.5 bench:pt-2 bench:tracking-tight',
};

export function House({ pages }: { pages: readonly Page[] }) {
  const roomy = useMediaQuery('(min-width: 52rem)');
  const large = useMediaQuery('(min-width: 70rem)');
  const [pointed, setPointed] = useState<string>();

  const plan = roomy ? wide : narrow;
  const cell = large ? 4 : 3;
  const open = pointed === undefined ? starts : [pointed];
  const page = pages.find(({ path }) => path === pointed);

  return (
    <div>
      <PixelArt
        cell={cell}
        className='mx-auto'
        columns={plan.columns}
        draw={(easel) => draw(easel, plan, open)}
        rows={plan.rows}
      >
        <p className='absolute top-0 left-0 text-lg font-semibold tracking-tight'>
          Use Lab
        </p>
        <p
          className='absolute text-lg/6 font-semibold tracking-tight'
          style={{ left: plan.cellar.x * cell, top: (plan.ground + 5) * cell }}
        >
          Run Lab
        </p>
        <ul onPointerLeave={() => setPointed(undefined)}>
          {pages.map(({ path, title }) => {
            const spot = plan.spots.find(
              (candidate) => candidate.path === path
            );

            if (!spot) {
              return null;
            }

            const { box, kind } = spot;

            return (
              <li key={path}>
                <Link
                  className={cn(
                    'absolute text-xs/4 font-medium after:absolute after:-inset-(--wall) bench:text-sm/4.5',
                    places[kind]
                  )}
                  onBlur={() => setPointed(undefined)}
                  onFocus={() => setPointed(path)}
                  onPointerEnter={() => setPointed(path)}
                  params={{ _splat: path }}
                  style={{
                    '--wall': `${cell}px`,
                    height: box.height * cell,
                    left: box.x * cell,
                    top: box.y * cell,
                    width: box.width * cell,
                  }}
                  to='/docs/$'
                >
                  {title}
                </Link>
              </li>
            );
          })}
        </ul>
      </PixelArt>
      {roomy && (
        <p aria-hidden className='mt-5 text-center text-muted-foreground'>
          {page?.detail ??
            'The lights are on where to start: First steps to use Lab, Install to run your own.'}
        </p>
      )}
    </div>
  );
}
