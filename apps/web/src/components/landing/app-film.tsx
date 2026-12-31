import { Checkbox } from '@/components/ui/checkbox';
import { UserAvatar } from '@/components/ui/user-avatar';
import { ArrowUp } from 'lucide-react';

import { Cast, CardHead } from './cast';
import { type FilmReel, type Shot, type Stage, placeOf } from './film';
import { glide, scatter, settle, share, spring } from './film-time';
import { CELL, Sky, type Speck, Specks, dithered } from './pixels';

const REQUEST = 'Make a chore chart we can all tick off';

const BIG = 2.3;

const chores = [
  {
    name: 'Dishes',
    ticked: 6.3,
    tone: 'bg-person-1/10 text-person-1',
    who: 'Sam',
  },
  {
    name: 'Bins out',
    ticked: 7,
    tone: 'bg-person-2/10 text-person-2',
    who: 'Ada',
  },
  {
    name: 'Feed the cat',
    ticked: 7.7,
    tone: 'bg-person-3/10 text-person-3',
    who: 'Noor',
  },
  {
    name: 'Water the plants',
    ticked: 8.6,
    tone: 'bg-person-1/10 text-person-1',
    who: 'Sam',
  },
];

const skies = {
  dark: {
    core: 0xc9913a,
    glow: 0xa5584d,
    stops: [
      [0, 0x0d1318],
      [0.42, 0x14242d],
      [0.72, 0x1d4356],
      [1, 0x2b6f92],
    ],
  },
  light: {
    core: 0xf1be58,
    glow: 0xf09082,
    stops: [
      [0, 0xe6eff6],
      [0.42, 0xcfe2ee],
      [0.72, 0xa5cfe6],
      [1, 0x7dbede],
    ],
  },
} as const;

const sparks = [0x4d9abf, 0xf1be58, 0xf09082] as const;

function built(at: number, stage: Stage): Speck[] {
  const card = placeOf(stage, 'card');
  const left = Math.floor(card.x / CELL);
  const top = Math.floor(card.y / CELL);
  const columns = Math.ceil(card.width / CELL);
  const rows = Math.ceil(card.height / CELL);
  const fromX = stage.width / 2 / CELL;
  const fromY = stage.height / 2 / CELL - 4;

  return Array.from({ length: columns * rows }, (_, cell) => {
    const x = cell % columns;
    const y = Math.floor(cell / columns);
    const chance = scatter(x, y);
    const other = scatter(y + 9, x + 4);
    const leaves = 2.95 + chance * 1.35;
    const gone = 5 + ((rows - y) / rows) * 0.35 + other * 0.4;
    const progress = share(at, leaves, leaves + 0.7);
    const arc = Math.sin(progress * Math.PI);
    const along = glide(progress);

    return {
      color: sparks[Math.floor(other * 3)] ?? sparks[0],
      shown: progress > 0 && at < gone,
      x: fromX + (left + x - fromX) * along + arc * (other - 0.5) * 26,
      y: fromY + (top + y - fromY) * along - arc * (2 + 7 * chance),
    };
  }).filter(({ shown }) => shown);
}

function burst(at: number, stage: Stage): Speck[] {
  const flask = placeOf(stage, 'flask');
  const since = at - 8.7;

  return Array.from({ length: 22 }, (_, index) => {
    const angle = -Math.PI * (0.1 + 0.8 * scatter(index, 1));
    const speed = 16 + 20 * scatter(index, 2);

    return {
      color: sparks[index % 3] ?? sparks[0],
      shown: since > 0 && since < 0.7 + 0.5 * scatter(index, 3),
      x: (flask.x + flask.width / 2) / CELL + Math.cos(angle) * speed * since,
      y: flask.y / CELL + Math.sin(angle) * speed * since + 26 * since ** 2,
    };
  }).filter(({ shown }) => shown);
}

function moodAt(at: number) {
  if (at < 4.9) {
    return 'running';
  }

  return at > 8.9 && at < 9.9 ? 'done' : 'idle';
}

function Scene({ at, dark, stage }: Shot) {
  const { core, glow, stops } = skies[dark ? 'dark' : 'light'];
  const { columns, height, rows, width } = stage;
  const flask = placeOf(stage, 'flask');
  const reach = placeOf(stage, 'box').x - placeOf(stage, 'who').x - 14;
  const sent = share(at, 2.15, 2.6);
  const shown = share(at, 0.25, 0.8);
  const said = share(at, 2.25, 2.85);
  const away = 1 - glide(share(at, 4.5, 5.2));
  const grown = 0.4 + 0.6 * spring(share(at, 2.6, 3.2));
  const flaskX = (width / 2 - flask.x - flask.width / 2) * away;
  const flaskY = (height / 2 - flask.y - 10) * away;

  return (
    <>
      <Sky
        grid={stage}
        paint={(x, y, edge) => {
          const far =
            Math.hypot(x - columns * 0.84, (y - rows) * 1.15) / columns;

          if ((0.17 - far) * 9 > edge) {
            return core;
          }

          return (0.3 - far) * 7 > edge
            ? glow
            : dithered(stops, y / (rows - 1), edge);
        }}
      />
      <Cast
        asked={REQUEST}
        askedStyle={{
          opacity: Math.min(1, said * 3),
          transform: `translateY(${120 * (1 - spring(said))}px)`,
        }}
        cardClassName='pb-3'
        cardStyle={{ opacity: share(at, 4.75, 5.1) }}
        flaskStyle={{
          opacity: share(at, 2.6, 2.75),
          transform: `translate(${flaskX}px, ${flaskY}px) scale(${(1 + (BIG - 1) * away) * grown})`,
        }}
        mood={moodAt(at)}
      >
        <CardHead
          note={`${chores.filter(({ ticked }) => at > ticked).length} of 4 done`}
          title='Chores'
        />
        {chores.map(({ name, ticked, tone, who }) => {
          const done = at > ticked;
          const coming = glide(share(at, ticked - 0.75, ticked));
          const staying = 1 - glide(share(at, ticked + 0.15, ticked + 0.65));
          const x = (90 * (1 - coming) + reach * coming) * staying;
          const y = (60 * (1 - coming) + 9 * coming) * staying;

          return (
            <div
              key={name}
              className='flex h-11.5 items-center gap-3 text-base'
            >
              <span className='flex' data-place='box'>
                <Checkbox checked={done} className='size-5' />
              </span>
              <span
                className='strike-sweep data-done:text-muted-foreground'
                data-done={done || undefined}
              >
                {name}
              </span>
              <span
                className='relative ml-auto flex'
                data-place='who'
                style={{
                  opacity: share(at, ticked - 0.75, ticked - 0.6),
                  transform: `translate(${x}px, ${y}px)`,
                }}
              >
                <UserAvatar
                  className='size-7'
                  tone={tone}
                  user={{ name: who }}
                />
              </span>
            </div>
          );
        })}
      </Cast>
      <div
        className='absolute inset-x-4 bottom-10 mx-auto flex min-h-16 max-w-110 items-center gap-3 rounded-3xl border bg-card py-3 pr-3 pl-5 text-base shadow-sm'
        style={{
          opacity: share(at, 0.25, 0.5) * (1 - Math.min(1, sent * 2.4)),
          transform: `translateY(${24 * (1 - spring(shown)) - 60 * settle(sent)}px) scale(${1 - 0.06 * sent})`,
        }}
      >
        <span className='flex-1'>
          {REQUEST.slice(0, Math.round(REQUEST.length * share(at, 0.6, 1.9)))}
          <span className='ml-px inline-block h-4.5 w-0.5 bg-foreground align-text-bottom' />
        </span>
        <span
          className='flex size-9 items-center justify-center rounded-full bg-primary text-primary-foreground'
          style={{
            transform: `scale(${1 - 0.14 * Math.sin(Math.PI * share(at, 2, 2.2))})`,
          }}
        >
          <ArrowUp className='size-4' />
        </span>
      </div>
      <Specks
        grid={stage}
        specks={[...built(at, stage), ...burst(at, stage)]}
      />
    </>
  );
}

export const appFilm: FilmReel = { Scene, seconds: 10.4 };
