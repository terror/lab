import { CardHead, Cast } from './cast';
import type { FilmReel, Shot } from './film';
import { glide, rise, scatter, share, spring } from './film-time';
import { Sky, dithered, mix } from './pixels';

const LEAVES = 3 * 24 + 20.5;

const DUE = 6 * 24 + 17;

const days = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
];

const dinners = [
  { day: 'Mon', dish: 'Lentil soup' },
  { day: 'Tue', dish: 'Fish tacos' },
  { day: 'Wed', dish: 'Vegetable curry' },
  { day: 'Thu', dish: 'Mushroom omelettes' },
  { day: 'Fri', dish: 'Pizza night' },
];

type Hue = readonly [number, number, number, number];

type Hours = readonly [
  { from: number; hue: Hue },
  ...{ from: number; hue: Hue }[],
];

const nights = {
  dark: [0x07090f, 0x0b1120, 0x121c33, 0x1b2a45],
  light: [0x1d2a44, 0x2b3d5e, 0x3f5a80, 0x5f7fa6],
} as const;

const noons = {
  dark: [0x0f1a22, 0x143040, 0x1f5068, 0x2b6f92],
  light: [0xcfe2ee, 0xa5cfe6, 0x7dbede, 0x4d9abf],
} as const;

const skies = {
  dark: [
    { from: 0, hue: nights.dark },
    { from: 4.6, hue: [0x0a0f1a, 0x141f33, 0x2c2c44, 0x55394a] },
    { from: 6, hue: [0x0d1420, 0x1b2a3d, 0x4a3440, 0x8a4f49] },
    { from: 10, hue: noons.dark },
    { from: 14, hue: noons.dark },
    { from: 16.6, hue: [0x10151f, 0x2a2436, 0x7a4640, 0xa97c36] },
    { from: 18.4, hue: [0x0e1220, 0x241f38, 0x6d3f45, 0x8a5f34] },
    { from: 21, hue: nights.dark },
    { from: 24, hue: nights.dark },
  ],
  light: [
    { from: 0, hue: nights.light },
    { from: 4.6, hue: [0x34466a, 0x55638a, 0xa08aa6, 0xdc9d97] },
    { from: 6, hue: [0x8fb2cc, 0xc9d9e6, 0xf6c9bf, 0xf1be58] },
    { from: 10, hue: noons.light },
    { from: 14, hue: noons.light },
    { from: 16.6, hue: [0xc9dcea, 0xf3dcd5, 0xf3aa9e, 0xf1be58] },
    { from: 18.4, hue: [0x8ea9c6, 0xd9b5b8, 0xf09082, 0xf1be58] },
    { from: 21, hue: nights.light },
    { from: 24, hue: nights.light },
  ],
} satisfies Record<string, Hours>;

function hueAt(hours: Hours, hour: number): Hue {
  const next = hours.find(({ from }) => from > hour) ?? hours[0];
  const last = hours.findLast(({ from }) => from <= hour) ?? hours[0];
  const progress = share(hour, last.from, next.from);
  const [first, second, third, fourth] = last.hue;

  return [
    mix(first, next.hue[0], progress),
    mix(second, next.hue[1], progress),
    mix(third, next.hue[2], progress),
    mix(fourth, next.hue[3], progress),
  ];
}

function clock(hour: number) {
  const minutes = Math.floor(hour * 6) * 10;
  const hours = Math.floor(minutes / 60) % 24;
  const past = String(minutes % 60).padStart(2, '0');

  return `${hours % 12 || 12}:${past} ${hours < 12 ? 'AM' : 'PM'}`;
}

const moods = [
  { mood: 'idle', until: 1.5 },
  { mood: 'doze', until: 5.9 },
  { mood: 'wake', until: 6.5 },
  { mood: 'running', until: 7.8 },
  { mood: 'done', until: 8.8 },
] as const;

function Scene({ at, dark, stage: { columns, rows } }: Shot) {
  const passed = share(at, 1.5, 6);

  const hours = LEAVES + (DUE - LEAVES) * (glide(passed) * 0.5 + passed * 0.5);

  const hour = hours % 24;
  const [top, upper, lower, bottom] = hueAt(
    skies[dark ? 'dark' : 'light'],
    hour
  );
  const night = hour < 5 || hour > 20;
  const star = dark ? 0x5a6685 : 0xc9d6ea;
  const slim = columns < 60;
  const landed = share(at, 6.5, 6.8);
  const shown = share(at, 0.75, 1.3);

  const orb = (along: number) => ({
    up: along >= 0 && along <= 1,
    x: columns * (0.04 + (slim ? 0.74 : 0.92) * along),
    y:
      rows *
      (slim
        ? 1.24 - 1.14 * Math.sin(Math.PI * along)
        : 0.98 - 0.88 * Math.sin(Math.PI * along)),
  });

  const sun = orb((hour - 6) / 12.5);
  const moon = orb(((hour + 5) % 24) / 11);

  return (
    <>
      <Sky
        grid={{ columns, rows }}
        paint={(x, y, edge) => {
          if (sun.up && Math.hypot(x - sun.x, y - sun.y) <= 5.2) {
            return 0xf1be58;
          }

          if (
            moon.up &&
            Math.hypot(x - moon.x, y - moon.y) <= 4.6 &&
            Math.hypot(x - moon.x - 2.5, y - moon.y + 1.6) >= 3.9
          ) {
            return 0xfaf0d6;
          }

          if (night && y < rows * 0.7 && scatter(x, y) > 0.988) {
            return star;
          }

          return dithered(
            [
              [0, top],
              [0.4, upper],
              [0.72, lower],
              [1, bottom],
            ],
            y / (rows - 1),
            edge
          );
        }}
      />
      <Cast
        asked='Every Sunday at 5 PM, plan five dinners'
        askedStyle={rise(at, 0.3, 30)}
        cardClassName='pb-3'
        cardStyle={{
          opacity: share(at, 0.75, 1),
          transform: `translateY(${24 * (1 - spring(shown))}px)`,
        }}
        flaskStyle={{ opacity: share(at, 0.75, 0.95) }}
        mood={moods.find(({ until }) => at < until)?.mood ?? 'idle'}
      >
        <CardHead note='Sunday, 5:00 PM' title='Five dinners' />
        {dinners.map(({ day, dish }, index) => {
          const progress = share(at, 6.85 + index * 0.16, 7.4 + index * 0.16);

          return (
            <div
              key={day}
              className='flex h-9.5 items-center gap-3 text-base'
              style={{
                opacity: Math.min(1, progress * 3),
                transform: `translateY(${-26 * (1 - spring(progress))}px)`,
              }}
            >
              <span className='w-10 text-sm text-muted-foreground'>{day}</span>
              {dish}
            </div>
          );
        })}
        <div
          className='absolute inset-x-0 top-10 bottom-0 flex flex-col items-center justify-center gap-1'
          style={{
            opacity: share(at, 0.8, 1.05) * (1 - landed),
            transform: `translateY(${-20 * landed}px) scale(${1 + 0.05 * Math.sin(Math.PI * share(at, 6, 6.35))})`,
          }}
        >
          <p className='text-4xl/12 font-semibold tracking-tight'>
            {days[Math.floor(hours / 24)]}
          </p>
          <p className='text-lg/6.5 text-muted-foreground tabular-nums'>
            {clock(hours)}
          </p>
        </div>
      </Cast>
    </>
  );
}

export const scheduleFilm: FilmReel = { Scene, seconds: 9.6 };
