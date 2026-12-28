import { CELL, rangeOf, snap, stamp } from '../pixels';
import type { Performer, Stage } from '../scene';

const CLOCK_GAP = 120;
const REGROW = 9;
const SHED_EVERY = 1.6;
const SHAKE_REST = 0.2;
const MOST_SEEDS = 70;

const SEED = ['# #', ' # ', ' # '];

const HEAD = [
  [0, -2],
  [1, -2],
  [2, -1],
  [2, 0],
  [2, 1],
  [1, 2],
  [0, 2],
  [-1, 2],
  [-2, 1],
  [-2, 0],
  [-2, -1],
  [-1, -2],
] as const;

type Clock = { along: number; bare: number; height: number; seeds: number };

type Seed = { phase: number; vx: number; vy: number; x: number; y: number };

export function dandelions(_day: Date, random = Math.random): Performer {
  const between = rangeOf(random);
  const clocks = new Array<Clock>();

  let seeds = new Array<Seed>();
  let rest = 0;
  let shed = 0;

  function seedAt(x: number, y: number, push: number): Seed {
    return {
      phase: random() * 6,
      vx: between(8, 20) + push * between(0.5, 1),
      vy: -between(7, 16) - push * between(0.1, 0.5),
      x,
      y,
    };
  }

  function headOf({ along, height }: Clock, stage: Stage) {
    return {
      x: snap(along * stage.width),
      y: snap(stage.height) - height * CELL,
    };
  }

  function loosen(clock: Clock, stage: Stage, push = 0) {
    const { x, y } = headOf(clock, stage);
    const [column, row] = HEAD[clock.seeds - 1] ?? HEAD[0];

    clock.seeds -= 1;
    seeds.push(seedAt(x + column * CELL, y + row * CELL, push));
  }

  function shake(stage: Stage) {
    const full = clocks.filter((clock) => clock.seeds > 0);
    const clock = full[Math.floor(random() * full.length)];

    if (clock) {
      loosen(clock, stage);
    }
  }

  function fit(stage: Stage) {
    const count = Math.round(stage.width / CLOCK_GAP);

    while (clocks.length < count) {
      clocks.push({
        along: (clocks.length + between(0.15, 0.85)) / count,
        bare: 0,
        height: Math.floor(between(9, 24)),
        seeds: HEAD.length,
      });

      seeds.push(
        seedAt(random() * stage.width, random() * stage.height, 0),
        seedAt(random() * stage.width, random() * stage.height, 0)
      );
    }

    clocks.length = count;
  }

  function regrow(seconds: number) {
    for (const clock of clocks) {
      clock.bare = clock.seeds > 0 ? 0 : clock.bare + seconds;

      if (clock.bare > REGROW) {
        clock.seeds = HEAD.length;
      }
    }
  }

  return {
    cue: (cue, stage) => {
      if (cue === 'type') {
        if (rest <= 0) {
          rest = SHAKE_REST;
          shake(stage);
        }

        return;
      }

      for (const seed of seeds) {
        seed.vx += 160;
      }

      for (const clock of clocks) {
        while (clock.seeds > 0) {
          loosen(clock, stage, 260);
        }
      }
    },
    draw: (context, stage) => {
      for (const clock of clocks) {
        const { x, y } = headOf(clock, stage);

        context.fillStyle = stage.ink('leaf');
        context.fillRect(x, y, CELL, clock.height * CELL);

        context.fillStyle = stage.ink('seed');
        context.fillRect(x - CELL, y, 3 * CELL, CELL);
        context.fillRect(x, y - CELL, CELL, 3 * CELL);

        for (const [column, row] of HEAD.slice(0, clock.seeds)) {
          context.fillRect(x + column * CELL, y + row * CELL, CELL, CELL);
        }
      }

      context.fillStyle = stage.ink('seed');

      for (const { x, y } of seeds) {
        stamp(context, SEED, snap(x), snap(y));
      }
    },
    step: (seconds, stage) => {
      rest -= seconds;
      shed += seconds;

      fit(stage);
      regrow(seconds);

      if (shed > SHED_EVERY && seeds.length < MOST_SEEDS) {
        shed = 0;
        shake(stage);
      }

      for (const seed of seeds) {
        seed.phase += seconds;
        seed.vx += (14 - seed.vx) * Math.min(1, 0.6 * seconds);
        seed.vy += (-11 - seed.vy) * Math.min(1, 0.6 * seconds);
        seed.x += (seed.vx + 8 * Math.sin(seed.phase)) * seconds;
        seed.y += (seed.vy + 6 * Math.cos(1.3 * seed.phase)) * seconds;
      }

      seeds = seeds.filter(({ x, y }) => x < stage.width && y > -3 * CELL);
    },
  };
}
