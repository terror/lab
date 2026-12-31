import { Button } from '@/components/ui/button';
import { UserAvatar } from '@/components/ui/user-avatar';

import { Cast } from './cast';
import { type Answer, type FilmReel, type Shot, placeOf } from './film';
import { glide, rise, scatter, share, spring } from './film-time';
import { CELL, Sky, dithered } from './pixels';

const HOLD = 3.1;

const FROZEN = 2.3;

const skies = {
  dark: {
    ash: [
      [0, 0x101010],
      [0.42, 0x191919],
      [0.72, 0x262626],
      [1, 0x363636],
    ],
    drops: [0x4d9abf, 0xf1be58, 0xf09082],
    spent: [0x4a4a4a, 0x5c5c5c, 0x525252],
    stops: [
      [0, 0x0d1318],
      [0.42, 0x14242d],
      [0.72, 0x1d4356],
      [1, 0x2b6f92],
    ],
  },
  light: {
    ash: [
      [0, 0xf0f0f0],
      [0.42, 0xe4e4e4],
      [0.72, 0xd4d4d4],
      [1, 0xc2c2c2],
    ],
    drops: [0x4d9abf, 0xf1be58, 0xf09082],
    spent: [0xa8a8a8, 0xb9b9b9, 0xb0b0b0],
    stops: [
      [0, 0xe6eff6],
      [0.42, 0xcfe2ee],
      [0.72, 0xa5cfe6],
      [1, 0x7dbede],
    ],
  },
} as const;

const results = {
  approved: { said: 'Done. It’s on Ada’s home page.', title: 'Approved' },
  denied: { said: 'All right. Nothing was shared.', title: 'Denied' },
} satisfies Record<Answer, { said: string; title: string }>;

function flowed(at: number, answer: Answer | undefined) {
  const slowing = share(at, FROZEN, FROZEN + 0.45);

  const before = Math.min(at, FROZEN) + 0.45 * (slowing - slowing ** 2 / 2);

  const starting = share(at, HOLD + 0.1, HOLD + 0.7);

  const after = 0.3 * starting ** 2 + Math.max(0, at - HOLD - 0.7);

  return before + (answer === 'approved' ? after * 1.3 : 0);
}

function dropsAt(flow: number, columns: number, rows: number) {
  const drops = Array.from(
    { length: Math.round(columns * 1.3) },
    (_, index) => {
      const speed = 9 + 12 * scatter(index, 5);
      const tall = rows * 1.2;
      const wide = columns * 1.2;

      const x = Math.floor((scatter(index, 3) * wide + flow * 4) % wide);
      const y = Math.floor((scatter(index, 7) * tall + flow * speed) % tall);

      return [y * columns + x, index % 3, x] as const;
    }
  );

  return new Map(
    drops.flatMap(([cell, kind, x]) => (x < columns ? [[cell, kind]] : []))
  );
}

function moodAt(at: number, answer: Answer | undefined) {
  if (at < 2.2) {
    return 'running';
  }

  if (!answer) {
    return 'waiting';
  }

  return answer === 'approved' && at < HOLD + 1.2 ? 'done' : 'idle';
}

function Scene({ answer, at, dark, onAnswer, stage }: Shot) {
  const { ash, drops: live, spent, stops } = skies[dark ? 'dark' : 'light'];
  const { columns, rows } = stage;
  const button = placeOf(stage, 'approve');
  const fromX = (button.x + button.width / 2) / CELL;
  const fromY = (button.y + button.height / 2) / CELL;
  const drops = dropsAt(flowed(at, answer), columns, rows);
  const frozen = glide(share(at, FROZEN, FROZEN + 0.45));
  const reach = share(at, HOLD, HOLD + 1.1) * columns * 1.3;
  const landed = spring(share(at, 1.9, 2.5));
  const bump = answer ? 0 : 4 * Math.sin(Math.PI * share(at, 2.05, 2.3));
  const asking = answer ? 1 - share(at, HOLD + 0.15, HOLD + 0.4) : 1;
  const told = answer ? share(at, HOLD + 0.4, HOLD + 0.9) : 0;

  return (
    <>
      <Sky
        grid={{ columns, rows }}
        paint={(x, y, edge) => {
          const gray =
            answer === 'approved'
              ? Math.hypot(x - fromX, y - fromY) >= reach
              : frozen > edge;

          const drop = drops.get(y * columns + x);

          return drop === undefined
            ? dithered(gray ? ash : stops, y / (rows - 1), edge)
            : ((gray ? spent : live)[drop] ?? live[0]);
        }}
      />
      <Cast
        asked='Share our chores with Ada'
        askedStyle={rise(at, 0.3, 30)}
        cardClassName='grid min-h-44'
        cardStyle={{
          opacity: share(at, 1.9, 2.05),
          transform: `translateY(${-90 * (1 - landed)}px)`,
        }}
        flaskStyle={{
          opacity: share(at, 0.7, 0.9),
          transform: `translateY(${bump}px)`,
        }}
        mood={moodAt(at, answer)}
      >
        <div
          className='col-start-1 row-start-1 flex flex-col gap-1'
          inert={at < HOLD || answer !== undefined}
          style={{ opacity: asking }}
        >
          <p className='text-xs font-medium text-status-attention-ink'>
            Needs you
          </p>
          <p className='text-lg/6 font-semibold tracking-tight'>
            Share “Chores” with Ada
          </p>
          <p className='text-sm text-muted-foreground'>
            Ada can use it, but can’t see this chat.
          </p>
          <div className='mt-auto flex gap-2 pt-3.5'>
            <Button
              className='h-11 px-4.5'
              data-place='approve'
              onClick={() => onAnswer('approved')}
              variant='outline'
            >
              Approve
            </Button>
            <Button
              className='h-11 px-4.5'
              onClick={() => onAnswer('denied')}
              variant='outline'
            >
              Deny
            </Button>
          </div>
        </div>
        <output
          className='pointer-events-none col-start-1 row-start-1 flex items-center justify-between gap-4'
          style={{
            opacity: Math.min(1, told * 3),
            transform: `translateY(${14 * (1 - spring(told))}px)`,
          }}
        >
          {answer && (
            <span className='flex flex-col gap-1'>
              <span className='text-lg/6 font-semibold tracking-tight'>
                {results[answer].title}
              </span>
              <span className='text-sm text-muted-foreground'>
                {results[answer].said}
              </span>
            </span>
          )}
          {answer === 'approved' && (
            <span
              aria-hidden
              className='flex w-24 shrink-0 flex-col gap-2 rounded-xl bg-muted p-3 text-xs font-semibold'
            >
              <span className='flex items-center justify-between'>
                Chores
                <UserAvatar
                  className='size-5'
                  tone='bg-person-2/10 text-person-2 text-xs'
                  user={{ name: 'Ada' }}
                />
              </span>
              <span className='h-1.5 bg-status-live' />
              <span className='h-1.5 w-2/3 bg-status-done' />
              <span className='h-1.5 w-1/2 bg-status-attention' />
            </span>
          )}
        </output>
      </Cast>
    </>
  );
}

export const askFilm: FilmReel = { hold: HOLD, Scene, seconds: 7.2 };
