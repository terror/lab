import { type Box, CELL, fade, rangeOf, snap } from '../pixels';
import type { Performer, Stage } from '../scene';

const AREA_PER_FLY = 34_000;
const MOST_FLIES = 34;
const ATTENTION = 2.5;
const BLADE_GAP = 3;

type Fly = {
  phase: number;
  rate: number;
  spot: number;
  toX: number;
  toY: number;
  vx: number;
  vy: number;
  x: number;
  y: number;
};

function beside(box: Box, spot: number) {
  const above = spot < 0.5;
  const along = above ? 2 * spot : 2 * spot - 1;

  return {
    x: box.left + along * box.width,
    y: above ? box.top - 5 * CELL : box.top + box.height + 4 * CELL,
  };
}

export function fireflies(_day: Date, random = Math.random): Performer {
  const between = rangeOf(random);
  const blades = new Array<number>();
  const flies = new Array<Fly>();

  let attention = 0;

  function hatch({ height, width }: Stage): Fly {
    return {
      phase: random() * 6,
      rate: between(0.9, 1.9),
      spot: random(),
      toX: random() * width,
      toY: random() * height,
      vx: 0,
      vy: 0,
      x: random() * width,
      y: random() * height,
    };
  }

  function fit(stage: Stage) {
    const area = stage.height * stage.width;
    const count = Math.min(MOST_FLIES, Math.round(area / AREA_PER_FLY));

    while (flies.length < count) {
      flies.push(hatch(stage));
    }

    flies.length = count;

    const wide = Math.ceil(stage.width / (BLADE_GAP * CELL));

    while (blades.length < wide) {
      blades.push(Math.floor(between(1, 7)));
    }

    blades.length = wide;
  }

  function drift(fly: Fly, seconds: number, stage: Stage) {
    const drawn = attention > 0 && stage.box;
    const goal = drawn ? beside(drawn, fly.spot) : { x: fly.toX, y: fly.toY };
    const distance = Math.hypot(goal.x - fly.x, goal.y - fly.y);
    const pace = drawn ? 150 : 22;
    const ease = Math.min(1, 1.6 * seconds);

    if (distance < 12) {
      fly.toX = random() * stage.width;
      fly.toY = random() * stage.height;
    } else {
      const speed = Math.min(pace, 2 * distance);

      fly.vx += (((goal.x - fly.x) / distance) * speed - fly.vx) * ease;
      fly.vy += (((goal.y - fly.y) / distance) * speed - fly.vy) * ease;
    }

    fly.phase += fly.rate * seconds;
    fly.x += (fly.vx + 9 * Math.sin(2.1 * fly.phase)) * seconds;
    fly.y += (fly.vy + 9 * Math.cos(1.7 * fly.phase)) * seconds;
  }

  function scatter(box: Box) {
    attention = 0;

    for (const fly of flies) {
      const x = fly.x - box.left - box.width / 2;
      const y = fly.y - box.top - box.height / 2;
      const distance = Math.max(1, Math.hypot(x, y));

      fly.vx = (x / distance) * 420;
      fly.vy = (y / distance) * 420;
    }
  }

  return {
    cue: (cue, { box }) => {
      if (cue === 'type') {
        attention = ATTENTION;
      } else if (box) {
        scatter(box);
      }
    },
    draw: (context, stage) => {
      context.fillStyle = stage.ink('leaf-shade');

      for (const [index, height] of blades.entries()) {
        context.fillRect(
          index * BLADE_GAP * CELL,
          stage.height - height * CELL,
          CELL,
          height * CELL
        );
      }

      for (const fly of flies) {
        const x = snap(fly.x);
        const y = snap(fly.y);
        const glow = attention > 0 ? 1 : Math.sin(fly.phase);

        if (glow > 0) {
          fade(context, glow);
          context.fillStyle = stage.ink('spark-yellow-wash');
          context.fillRect(x - 2 * CELL, y - CELL, 5 * CELL, 3 * CELL);
          context.fillRect(x - CELL, y - 2 * CELL, 3 * CELL, 5 * CELL);
          context.fillStyle = stage.ink('spark-yellow');
          context.fillRect(x, y, CELL, CELL);
        }
      }

      context.globalAlpha = 1;
    },
    step: (seconds, stage) => {
      attention -= seconds;

      fit(stage);

      for (const fly of flies) {
        drift(fly, seconds, stage);
      }
    },
  };
}
