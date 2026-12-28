import { CELL, rangeOf, topEdge } from '../pixels';
import type { Performer, Stage } from '../scene';

const GROUND_GAP = 26;
const BOX_GAP = 44;
const SOIL = 2;

const GROW_REST = 0.12;
const GUST = 1.6;

const PETALS = ['spark-coral', 'spark-yellow', 'spark-blue'];

type Sprout = {
  along: number;
  grown: number;
  height: number;
  petal: string;
  speed: number;
  sway: number;
};

export function sprouts(_day: Date, random = Math.random): Performer {
  const between = rangeOf(random);
  const ground = new Array<Sprout>();
  const rim = new Array<Sprout>();

  let gust = 0;
  let rest = 0;
  let time = 0;

  function sprout(height: number): Sprout {
    return {
      along: random(),
      grown: height * between(0.3, 0.9),
      height,
      petal: PETALS[Math.floor(random() * PETALS.length)] ?? 'spark-coral',
      speed: between(0.01, 0.05),
      sway: random() * 6,
    };
  }

  function fit(bed: Sprout[], count: number, from: number, to: number) {
    while (bed.length < count) {
      bed.push(sprout(Math.floor(between(from, to))));
    }

    bed.length = count;
  }

  function paint(
    context: CanvasRenderingContext2D,
    stage: Stage,
    { grown, height, petal, sway }: Sprout,
    from: { x: number; y: number }
  ) {
    const tall = Math.floor(grown);
    const lean = 0.8 * Math.sin(time + sway) + 5 * (gust / GUST);

    const bend = (level: number) =>
      Math.round(lean * (level / 10) ** 1.5) * CELL;

    context.fillStyle = stage.ink('leaf');

    for (let level = 1; level <= tall; level++) {
      const x = from.x + bend(level);
      const y = from.y - level * CELL;

      context.fillRect(x, y, CELL, CELL);

      if (level % 3 === 2 && level < tall) {
        const side = level % 2 === 0 ? CELL : -CELL;

        context.fillRect(x + side, y - CELL, CELL, CELL);
      }
    }

    const x = from.x + bend(tall);
    const y = from.y - tall * CELL;

    if (grown < height) {
      context.fillRect(x - CELL, y - CELL, CELL, CELL);
      context.fillRect(x + CELL, y - CELL, CELL, CELL);
      return;
    }

    context.fillStyle = stage.ink(petal);
    context.fillRect(x - CELL, y - CELL, 3 * CELL, CELL);
    context.fillRect(x, y - 2 * CELL, CELL, 3 * CELL);
  }

  return {
    cue: (cue) => {
      if (cue === 'send') {
        gust = GUST;
        return;
      }

      const growing = [...rim, ...ground].filter(
        ({ grown, height }) => grown < height
      );

      const each = growing[Math.floor(random() * growing.length)];

      if (each && rest <= 0) {
        each.grown = Math.min(each.height, each.grown + 1);
        rest = GROW_REST;
      }
    },
    draw: (context, stage) => {
      const floor = stage.height - SOIL * CELL;

      context.fillStyle = stage.ink('leaf-shade');
      context.fillRect(0, floor, stage.width, SOIL * CELL);

      for (const each of ground) {
        const x = Math.floor((each.along * stage.width) / CELL) * CELL;

        paint(context, stage, each, { x, y: floor });
      }

      if (!stage.box) {
        return;
      }

      const { count, left } = topEdge(stage.box);
      const y = Math.round(stage.box.top);

      for (const each of rim) {
        const x = left + Math.floor(each.along * count) * CELL;

        paint(context, stage, each, { x, y });
      }
    },
    step: (seconds, stage) => {
      gust = Math.max(0, gust - seconds);
      rest -= seconds;
      time += seconds;

      fit(ground, Math.round(stage.width / GROUND_GAP), 4, 16);
      fit(rim, Math.round((stage.box?.width ?? 0) / BOX_GAP), 2, 4);

      for (const each of [...ground, ...rim]) {
        each.grown = Math.min(each.height, each.grown + each.speed * seconds);
      }
    },
  };
}
