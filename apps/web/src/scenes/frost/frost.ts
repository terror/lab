import { CELL, rangeOf, topEdge } from '../pixels';
import type { Performer, Stage } from '../scene';

const PAGE_GAP = 130;
const MOST_FERNS = 36;
const BOX_GAP = 64;

const THAW = 22;
const THAW_REST = 0.15;

const COMPASS = [
  [1, 0],
  [1, 1],
  [0, 1],
  [-1, 1],
  [-1, 0],
  [-1, -1],
  [0, -1],
  [1, -1],
] as const;

const SIDES = ['left', 'top', 'right', 'bottom'] as const;

type Side = (typeof SIDES)[number];

type Crystal = { at: number; barb: boolean; x: number; y: number };

type Fern = {
  along: number;
  crystals: Crystal[];
  grown: number;
  length: number;
  melting: number;
  side: Side;
  speed: number;
};

function toward(direction: number) {
  return COMPASS[(direction + 8) % 8] ?? COMPASS[0];
}

function fern(direction: number, length: number) {
  const [stemX, stemY] = toward(direction);
  const crystals = new Array<Crystal>();

  for (let at = 0; at < length; at++) {
    crystals.push({ at, barb: false, x: at * stemX, y: at * stemY });

    if (at % 3 !== 1) {
      continue;
    }

    for (const turn of [-1, 1]) {
      const [x, y] = toward(direction + turn);

      for (let out = 1; out <= (length - at) / 2; out++) {
        crystals.push({
          at: at + out,
          barb: true,
          x: at * stemX + out * x,
          y: at * stemY + out * y,
        });
      }
    }
  }

  return crystals;
}

function root({ along, side }: Fern, { height, width }: Stage) {
  const x = Math.floor((along * width) / CELL) * CELL;
  const y = Math.floor((along * height) / CELL) * CELL;

  return {
    bottom: { x, y: height - CELL },
    left: { x: 0, y },
    right: { x: width - CELL, y },
    top: { x, y: 0 },
  }[side];
}

export function frost(_day: Date, random = Math.random): Performer {
  const between = rangeOf(random);
  const page = new Array<Fern>();
  const rim = new Array<Fern>();

  let rest = 0;

  function sprout(side: Side, length: number): Fern {
    const inward = 2 * SIDES.indexOf(side);
    const direction = inward + Math.floor(between(-1, 2));

    return {
      along: random(),
      crystals: fern(direction, length),
      grown: length * between(0.5, 1),
      length,
      melting: 0,
      side,
      speed: between(0.4, 1),
    };
  }

  function fit(ferns: Fern[], count: number, make: () => Fern) {
    while (ferns.length < count) {
      ferns.push(make());
    }

    ferns.length = count;
  }

  function creep(each: Fern, seconds: number) {
    if (each.melting > 0) {
      each.melting -= seconds;
      each.grown = Math.max(0, each.grown - THAW * seconds);
    } else {
      each.grown = Math.min(each.length, each.grown + each.speed * seconds);
    }
  }

  function paint(
    context: CanvasRenderingContext2D,
    stage: Stage,
    { crystals, grown }: Fern,
    from: { x: number; y: number }
  ) {
    for (const { at, barb, x, y } of crystals) {
      if (at < grown) {
        context.fillStyle = stage.ink(barb ? 'frost-shade' : 'frost');
        context.fillRect(from.x + x * CELL, from.y + y * CELL, CELL, CELL);
      }
    }
  }

  return {
    cue: (cue) => {
      if (cue === 'send') {
        for (const each of [...page, ...rim]) {
          each.melting = 1.5;
        }
      } else if (rest <= 0) {
        const grown = rim.filter((each) => each.melting <= 0 && each.grown > 1);
        const each = grown[Math.floor(random() * grown.length)];

        if (each) {
          each.melting = 0.4;
          rest = THAW_REST;
        }
      }
    },
    draw: (context, stage) => {
      for (const each of page) {
        paint(context, stage, each, root(each, stage));
      }

      if (!stage.box) {
        return;
      }

      const { count, left } = topEdge(stage.box);
      const y = Math.round(stage.box.top) - CELL;

      for (const each of rim) {
        const x = left + Math.floor(each.along * count) * CELL;

        paint(context, stage, each, { x, y });
      }
    },
    step: (seconds, stage) => {
      const around = 2 * (stage.height + stage.width);

      rest -= seconds;

      fit(page, Math.min(MOST_FERNS, Math.round(around / PAGE_GAP)), () => {
        const side = SIDES[Math.floor(random() * SIDES.length)] ?? 'top';

        return sprout(side, Math.floor(between(8, 22)));
      });

      fit(rim, Math.round((stage.box?.width ?? 0) / BOX_GAP), () =>
        sprout('bottom', Math.floor(between(3, 5)))
      );

      for (const each of [...page, ...rim]) {
        creep(each, seconds);
      }
    },
  };
}
