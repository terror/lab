import { LiveMark } from '@/components/ui/live-mark';
import { Mention } from '@/components/ui/mention';
import { UserAvatar } from '@/components/ui/user-avatar';

import { Said } from './cast';
import type { FilmReel, Shot } from './film';
import { glide, rise, scatter, share, spring } from './film-time';
import { Sky, dithered } from './pixels';

const CORAL = 0xf09082;

const YELLOW = 0xf1be58;

const looks = {
  dark: {
    cloud: [0x1a2026, 0x232c34, 0x2d3942],
    far: 0x2f5a3b,
    near: 0x3f6b4a,
    rain: 0x5b8aa8,
    sand: 0x8a6a35,
    sea: [0x2b6f92, 0x1f5068, 0x7dbadb],
    sky: [
      [0, 0x0f1a22],
      [0.6, 0x143040],
      [1, 0x1d4356],
    ],
    string: 0xc9c9c9,
  },
  light: {
    cloud: [0xd3dbe2, 0xbcc8d2, 0xa7b6c2],
    far: 0x9cc5a0,
    near: 0x5e9e68,
    rain: 0x6f9ab5,
    sand: 0xf4d9a0,
    sea: [0x4d9abf, 0x368eb3, 0xcfe2ee],
    sky: [
      [0, 0xdcebf5],
      [0.6, 0xc3deed],
      [1, 0xa5cfe6],
    ],
    string: 0x5b6670,
  },
} as const;

type Look = (typeof looks)[keyof typeof looks];

type View = { at: number; columns: number; look: Look; rows: number };

function kiteOf({ at, columns, rows }: View) {
  const flown = glide(share(at, 6.3, 8.2));
  const slim = columns < 60;
  const height = slim ? 0.33 : 0.64;
  const x = Math.round(columns * 0.93 + 1.5 * Math.sin(at * 1.3));
  const y = Math.round(
    rows * (0.94 - flown * height) + (slim ? 0.8 : 1.5) * Math.sin(at * 2)
  );
  const fromX = Math.round(columns * 0.8);
  const fromY = rows - 9;

  const string = new Set(
    Array.from({ length: 61 }, (_, step) => {
      const along = step / 60;
      const sag = 3 * Math.sin(Math.PI * along);
      const across = Math.round(fromX + (x - fromX) * along);
      const down = Math.round(fromY + (y + 3 - fromY) * along + sag);

      return down * columns + across;
    })
  );

  return flown > 0.02 ? { string, x, y } : undefined;
}

function wave({ at, look: { sea }, rows }: View, x: number, y: number) {
  if (Math.sin(y * 1.9 + at * 1.6 + x * 0.5) > 0.82) {
    return sea[2];
  }

  return y > rows - 5 ? sea[1] : sea[0];
}

function weather(view: View, x: number, y: number, edge: number) {
  const {
    at,
    columns,
    look: { cloud, rain },
    rows,
  } = view;

  const wet = glide(share(at, 4.2, 5.6));
  const cover = wet * share((0.56 - x / columns) * 7 + 0.5, 0, 1);

  if (cover <= 0.15) {
    return undefined;
  }

  const fallen =
    y - Math.floor(at * 26) + 4_000 + Math.floor(scatter(x, 2) * 40);

  if (scatter(x, 9) < cover * 0.5 && fallen % 14 < 2 && y > rows * 0.1) {
    return rain;
  }

  if (cover <= edge) {
    return undefined;
  }

  const down = y / rows;

  if (down * 1.6 <= edge) {
    return cloud[2];
  }

  return (down - 0.55) * 2 > edge ? cloud[0] : cloud[1];
}

function Scene({ at, dark, stage: { columns, rows } }: Shot) {
  const look = looks[dark ? 'dark' : 'light'];
  const view = { at, columns, look, rows };
  const kite = kiteOf(view);
  const answered = share(at, 5.2, 5.7);

  return (
    <>
      <Sky
        grid={{ columns, rows }}
        paint={(x, y, edge) => {
          const across = x / columns;
          const shore = 0.5 + 0.02 * Math.sin(y * 0.9);
          const inland = across > shore;

          if (kite) {
            const side = Math.abs(x - kite.x);
            const tall = Math.abs(y - kite.y);

            if (side + tall <= 3) {
              return x < kite.x === y < kite.y ? CORAL : YELLOW;
            }
          }

          const hill =
            rows -
            6 -
            5 * Math.sin((across - 0.5) * 5.2) -
            1.5 * Math.sin(across * 17);

          if (inland && y > hill) {
            return look.near;
          }

          if (kite?.string.has(y * columns + x)) {
            return look.string;
          }

          const ridge = rows - 10 - 5 * Math.sin((across - 0.42) * 6.6 + 0.8);

          if (across > shore + 0.02 && y > ridge) {
            return look.far;
          }

          if (!inland && y > rows - 8) {
            return across > shore - 0.05 && y > rows - 4
              ? look.sand
              : wave(view, x, y);
          }

          const falling = weather(view, x, y, edge);

          if (falling !== undefined) {
            return falling;
          }

          const sunny =
            columns >= 60 &&
            Math.hypot(x - columns * 0.84, y - rows * 0.13) < 4.6;

          return sunny ? YELLOW : dithered(look.sky, y / (rows - 1), edge);
        }}
      />
      <div className='relative mb-24 flex w-full max-w-102 flex-col gap-2.5'>
        <Said className='self-end' style={rise(at, 0.4)}>
          Beach or hills on Saturday?
        </Said>
        <div className='flex items-end gap-2' style={rise(at, 1.5)}>
          <UserAvatar
            className='size-7'
            tone='bg-person-1/10 text-person-1'
            user={{ name: 'Sam' }}
          />
          <Said>
            <span className='block text-xs text-muted-foreground'>Sam</span>
            Beach. I’ll bring the kite
          </Said>
        </div>
        <Said className='self-end' style={rise(at, 2.8)}>
          <Mention>@Lab</Mention> which one stays dry?
        </Said>
        <div
          className='flex items-end gap-2'
          style={{ opacity: share(at, 3.5, 3.7) }}
        >
          <span className='flex size-7 items-center justify-center rounded-full border bg-card'>
            <LiveMark
              className='size-4.5'
              state={at < 5.2 ? 'running' : 'idle'}
            />
          </span>
          <Said
            className='max-w-46'
            style={{
              opacity: Math.min(1, answered * 3),
              transform: `translateY(${16 * (1 - spring(answered))}px)`,
            }}
          >
            <span className='block text-xs text-muted-foreground'>Lab</span>
            The hills. The coast has rain from noon.
          </Said>
        </div>
      </div>
    </>
  );
}

export const chatFilm: FilmReel = { Scene, seconds: 8.8 };
