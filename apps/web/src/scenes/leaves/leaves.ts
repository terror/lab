import { type Box, CELL, rangeOf, snap, stamp, topEdge } from '../pixels';
import type { Performer, Stage } from '../scene';

const AREA_PER_LEAF = 42_000;
const MOST_LEAVES = 26;
const PILE_GAP = 34;
const GRAVITY = 150;
const RUSTLE_REST = 0.25;

const TUMBLE = [
  ['## ', '###', ' ##'],
  ['   ', '###', '   '],
  [' ##', '###', '## '],
  [' # ', ' # ', ' # '],
];

const LYING = [['###'], ['## ', '###'], [' ##', '###']];

const INKS = ['spark-coral', 'spark-yellow', 'autumn'];

type Leaf = {
  blown: boolean;
  ink: string;
  phase: number;
  vx: number;
  vy: number;
  x: number;
  y: number;
};

type Fallen = { along: number; art: string[]; ink: string };

function room(box: Box) {
  return Math.floor(topEdge(box).count / 4);
}

export function leaves(_day: Date, random = Math.random): Performer {
  const between = rangeOf(random);
  const falling = new Array<Leaf>();
  const ground = new Array<Fallen>();
  const pile = new Array<Fallen>();

  let blown = new Array<Leaf>();
  let rest = 0;

  function pick<T>(from: T[], fallback: T) {
    return from[Math.floor(random() * from.length)] ?? fallback;
  }

  function leafAt(y: number, { width }: Stage): Leaf {
    return {
      blown: false,
      ink: pick(INKS, 'autumn'),
      phase: random() * 6,
      vx: between(-6, 10),
      vy: between(20, 38),
      x: random() * width,
      y,
    };
  }

  function lie(along: number, ink = pick(INKS, 'autumn')): Fallen {
    return { along, art: pick(LYING, ['###']), ink };
  }

  function fit(stage: Stage) {
    const area = stage.height * stage.width;
    const count = Math.min(MOST_LEAVES, Math.round(area / AREA_PER_LEAF));

    while (falling.length < count) {
      falling.push(leafAt(random() * stage.height, stage));
    }

    falling.length = count;

    const wide = Math.round(stage.width / 7);

    while (ground.length < wide) {
      ground.push(lie(random()));
    }

    ground.length = wide;

    if (stage.box && pile.length === 0 && blown.length === 0) {
      const start = Math.round(stage.box.width / PILE_GAP / 2);

      for (let index = 0; index < start; index++) {
        pile.push(lie(random()));
      }
    }
  }

  function lands({ x, y }: Leaf, fallen: number, box: Box) {
    const { count, left } = topEdge(box);
    const along = (x - left) / (count * CELL);
    const bottom = y + 3 * CELL;

    if (along < 0 || along > 1 || bottom < box.top) {
      return undefined;
    }

    return bottom - fallen < box.top ? along : undefined;
  }

  function fall(seconds: number, stage: Stage) {
    for (const [index, leaf] of falling.entries()) {
      const fallen = leaf.vy * seconds;

      leaf.phase += seconds;
      leaf.x += (leaf.vx + 26 * Math.sin(1.8 * leaf.phase)) * seconds;
      leaf.y += fallen;

      const along = stage.box && lands(leaf, fallen, stage.box);

      if (along !== undefined && stage.box) {
        if (pile.length < room(stage.box)) {
          pile.push(lie(along, leaf.ink));
        }

        falling[index] = leafAt(-3 * CELL, stage);
      } else if (leaf.y > stage.height) {
        falling[index] = leafAt(-3 * CELL, stage);
      }
    }
  }

  function kick({ along, ink }: Fallen, box: Box, vx: number, vy: number) {
    const { count, left } = topEdge(box);

    blown.push({
      blown: true,
      ink,
      phase: random() * 6,
      vx,
      vy,
      x: left + along * count * CELL,
      y: box.top - 3 * CELL,
    });
  }

  function rustle(box: Box) {
    const [leaf] = pile.splice(Math.floor(random() * pile.length), 1);

    if (leaf) {
      const side = leaf.along < 0.5 ? -1 : 1;

      kick(leaf, box, side * between(30, 90), -between(70, 110));
    }
  }

  return {
    cue: (cue, { box }) => {
      if (!box) {
        return;
      }

      if (cue === 'send') {
        for (const leaf of pile.splice(0)) {
          kick(leaf, box, between(120, 420), -between(60, 190));
        }
      } else if (rest <= 0) {
        rest = RUSTLE_REST;
        rustle(box);
      }
    },
    draw: (context, stage) => {
      const paint = ({ art, ink }: Fallen, x: number, floor: number) => {
        context.fillStyle = stage.ink(ink);
        stamp(context, art, x, floor - art.length * CELL);
      };

      for (const [index, leaf] of ground.entries()) {
        const layer = (index % 3) * CELL;

        paint(leaf, snap(leaf.along * stage.width), stage.height - layer);
      }

      if (stage.box) {
        const { count, left } = topEdge(stage.box);

        for (const leaf of pile) {
          const column = Math.floor(leaf.along * (count - 3));

          paint(leaf, left + column * CELL, Math.round(stage.box.top));
        }
      }

      for (const { ink, phase, x, y } of [...falling, ...blown]) {
        const turn = Math.floor(2 * phase) % TUMBLE.length;

        context.fillStyle = stage.ink(ink);
        stamp(context, TUMBLE[turn] ?? [], snap(x), snap(y));
      }
    },
    step: (seconds, stage) => {
      rest -= seconds;

      fit(stage);
      fall(seconds, stage);

      for (const leaf of blown) {
        leaf.phase += 2 * seconds;
        leaf.vy += GRAVITY * seconds;
        leaf.x += leaf.vx * seconds;
        leaf.y += leaf.vy * seconds;
      }

      blown = blown.filter(({ y }) => y < stage.height);
    },
  };
}
