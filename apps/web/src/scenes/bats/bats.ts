import { flock } from '../flock';
import { CELL, snap, stamp, topEdge } from '../pixels';
import type { Performer, Stage } from '../scene';

const UP = ['#     #', '### ###', ' ##### ', '   #   '];
const DOWN = ['  # #  ', ' ##### ', '### ###', '#     #'];
const ASLEEP = [' ### ', ' ### ', '  #  '];

const WIDTH = 7;

const MOON = 9;

function drawMoon(context: CanvasRenderingContext2D, stage: Stage) {
  const x = snap(stage.width * 0.84);
  const y = snap(stage.height * 0.17);

  context.fillStyle = stage.ink('moon');

  for (let row = -MOON; row <= MOON; row++) {
    const half = Math.round(Math.sqrt((MOON + 0.5) ** 2 - row ** 2));

    context.fillRect(
      x - half * CELL,
      y + row * CELL,
      (2 * half + 1) * CELL,
      CELL
    );
  }
}

export function bats(_day: Date, random = Math.random): Performer {
  const { each, scatter, startle, step } = flock({
    count: 8,
    perchAt: (box, along) => {
      const { count, left } = topEdge(box);

      return {
        x: left + along * (count - WIDTH) * CELL,
        y: box.top + box.height,
      };
    },
    random,
    speed: 84,
  });

  return {
    cue: (cue, stage) => {
      if (cue === 'send') {
        scatter(stage);
      } else {
        startle(stage);
      }
    },
    draw: (context, stage) => {
      drawMoon(context, stage);

      context.fillStyle = stage.ink('bat');

      for (const { beat, perched, x, y } of each()) {
        const wings = (beat * 4) % 1 < 0.5 ? UP : DOWN;

        stamp(context, perched ? ASLEEP : wings, x, y);
      }
    },
    step,
  };
}
