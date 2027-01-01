import { useMediaQuery } from '@/lib/media';
import { cn } from '@/lib/utils';
import type { Page } from '@lab/protocol/docs';
import { Link } from '@tanstack/react-router';
import { useState } from 'react';

import { type Easel, PixelArt } from './art/pixel-art';
import {
  glassRoom,
  laptop,
  mailbox,
  microphone,
  modelTank,
  pantry,
  phone,
  roundWindow,
  sofa,
  study,
  telescope,
  toolbox,
} from './art/things';

const ROOM = { height: 44, width: 52 };

const ATTIC = 32;

const RIDGE = 3;

const FIRST = 'start/install';

const inside = {
  'start/install': study,
  'start/local-models': modelTank,
  'start/computer': glassRoom,
  'start/mac': laptop,
  'start/dictation': microphone,
  'running/people': sofa,
  'running/address': phone,
  'running/backups': pantry,
};

const around = {
  'running/problems': toolbox,
  'start/search': telescope,
  'start/services': mailbox,
};

type Box = { height: number; width: number; x: number; y: number };

type Spot = {
  box: Box;
  path: string;
  thing: typeof study;
  x: number;
  y: number;
};

function planFor(across: 2 | 4) {
  const narrow = across === 2;
  const side = narrow ? 2 : 21;
  const house = across * (ROOM.width + 1) + 1;
  const columns = house + side * 2;
  const ground = ATTIC + (8 / across) * (ROOM.height + 1) + 1;
  const middle = columns / 2;

  const rooms = Object.entries(inside).map(([path, thing], index): Spot => {
    const x = side + 1 + (index % across) * (ROOM.width + 1);
    const y = ATTIC + 1 + Math.floor(index / across) * (ROOM.height + 1);

    return { box: { ...ROOM, x, y }, path, thing, x: x - 2, y };
  });

  const places = narrow
    ? {
        'running/problems': {
          box: { height: 40, width: 54, x: 1, y: ground + 3 },
          x: 6,
          y: ground + 24,
        },
        'start/search': {
          box: { height: ATTIC - 4, width: 50, x: middle - 29, y: 4 },
          x: middle - 27,
          y: 10,
        },
        'start/services': {
          box: { height: 40, width: 54, x: 56, y: ground + 3 },
          x: 64,
          y: ground + 16,
        },
      }
    : {
        'running/problems': {
          box: { height: 42, width: side, x: 0, y: ground - 40 },
          x: 2,
          y: ground - 17,
        },
        'start/search': {
          box: { height: ATTIC - 4, width: 90, x: middle - 38, y: 4 },
          x: middle - 36,
          y: 9,
        },
        'start/services': {
          box: { height: 48, width: side, x: columns - side, y: ground - 46 },
          x: columns - 19,
          y: ground - 25,
        },
      };

  return {
    columns,
    ground,
    house,
    narrow,
    rooms,
    rows: ground + (narrow ? 46 : 8),
    side,
    slope: narrow ? 0.62 : 1.5,
    window: middle + (narrow ? 9 : 20),
    spots: [
      ...rooms,
      ...Object.entries(places).map(([path, place]): Spot => ({
        ...place,
        path,
        thing: around[path as keyof typeof around],
      })),
    ],
  };
}

type Plan = ReturnType<typeof planFor>;

const wide = planFor(4);

const narrow = planFor(2);

function drawRoof({ at, ink, pen, seconds }: Easel, plan: Plan, lit: boolean) {
  const { columns, house, side, slope } = plan;

  const left = (y: number) => Math.round(side + (ATTIC - y) * slope);

  const span = (y: number, inset: number, color: string) =>
    pen(left(y) + inset, y, columns - (left(y) + inset) * 2, 1, color);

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
      pen(x - 2, y - 1, 4, 2, ink.edge);
      pen(x - 1, y, 2, 1, ink.snow);
    }
  }

  const ridge = columns - left(RIDGE) * 2 + 2;

  pen(left(RIDGE) - 1, RIDGE - 2, ridge, 1, ink.edge);
  pen(left(RIDGE) - 1, RIDGE - 1, ridge, 2, ink.snow);
  roundWindow({ ink, lit, pen: at(plan.window, 10), seconds });
}

function drawGround({ ink, pen }: Easel, plan: Plan) {
  const top = plan.narrow ? plan.ground + 41 : plan.ground + 1;
  const end = plan.side + plan.house;

  for (let x = 0; x < plan.columns; x += 1) {
    const under = !plan.narrow && x >= plan.side && x < end;

    const drift = Math.round(
      Math.sin(x * 0.09) * 1.1 + Math.sin(x * 0.031 + 2) * 1.2
    );

    const y = under ? Math.max(plan.ground, top + drift) : top + drift;

    pen(x, y, 1, plan.rows - y, ink.snow);
    pen(x, y, 1, 1, ink.edge);
  }
}

function draw(easel: Easel, plan: Plan, open: string) {
  const { at, clip, ink, pen, seconds } = easel;

  drawRoof(easel, plan, open === 'start/search');
  pen(plan.side, ATTIC, plan.house, plan.ground - ATTIC, ink.wall);

  for (const { box, path } of plan.rooms) {
    pen(
      box.x,
      box.y,
      box.width,
      box.height,
      path === open ? ink.lit : ink.room
    );

    pen(box.x, box.y + box.height - 2, box.width, 2, ink.floor);
  }

  drawGround(easel, plan);

  for (const { box, path, thing, x, y } of plan.spots) {
    const lit = path === open;
    const busy = lit || path === FIRST || path === 'start/local-models';
    const inRoom = path in inside;

    const paint = () =>
      thing({ ink, lit, pen: at(x, y), seconds: busy ? seconds : 1 });

    if (inRoom) {
      clip(box.x, box.y, box.width, box.height, paint);
    } else {
      paint();
    }
  }
}

export function hasRoom({ path }: Page) {
  return path in inside || path in around;
}

export function House({ pages }: { pages: readonly Page[] }) {
  const roomy = useMediaQuery('(min-width: 52rem)');
  const large = useMediaQuery('(min-width: 70rem)');
  const [pointed, setPointed] = useState<string>();

  const plan = roomy ? wide : narrow;
  const cell = large ? 4 : 3;
  const open = pointed ?? FIRST;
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
        <ul onPointerLeave={() => setPointed(undefined)}>
          {pages.map(({ path, title }) => {
            const spot = plan.spots.find(
              (candidate) => candidate.path === path
            );

            if (!spot) {
              return null;
            }

            const { box } = spot;
            const outside = box.width === plan.side;

            return (
              <li key={path}>
                <Link
                  className={cn(
                    'absolute text-xs/4 font-medium bench:text-sm/4.5',
                    outside
                      ? 'px-0.5 text-center text-balance'
                      : 'px-2 pt-1.5 tracking-tight whitespace-nowrap bench:px-3 bench:pt-2'
                  )}
                  onBlur={() => setPointed(undefined)}
                  onFocus={() => setPointed(path)}
                  onPointerEnter={() => setPointed(path)}
                  params={{ _splat: path }}
                  style={{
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
          {page?.detail ?? 'Start with Install, or open any room.'}
        </p>
      )}
    </div>
  );
}
