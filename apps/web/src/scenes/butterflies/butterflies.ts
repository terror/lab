import { flock } from '../flock';
import { CELL, stamp, topEdge } from '../pixels';
import type { Performer } from '../scene';

const OPEN = ['##   ##', '### ###', ' ## ## ', '### ###', ' #   # '];
const SHUT = ['  # #  ', '  # #  ', '  # #  ', '  # #  ', '       '];
const BODY = ['       ', '   #   ', '   #   ', '   #   ', '   #   '];

const WIDTH = 7;

const WINGS = ['spark-coral', 'spark-blue', 'spark-yellow'];

export function butterflies(_day: Date, random = Math.random): Performer {
  const { each, scatter, startle, step } = flock({
    count: 7,
    perchAt: (box, along) => {
      const { count, left } = topEdge(box);

      return {
        x: left + along * (count - WIDTH) * CELL,
        y: box.top - OPEN.length * CELL,
      };
    },
    random,
    speed: 46,
  });

  let time = 0;

  return {
    cue: (cue, stage) => {
      if (cue === 'send') {
        scatter(stage);
      } else {
        startle(stage);
      }
    },
    draw: (context, stage) => {
      for (const [index, { beat, perched, x, y }] of each().entries()) {
        const flap = perched ? time / 2 + index / 3 : beat * 5;

        context.fillStyle = stage.ink(
          WINGS[index % WINGS.length] ?? 'spark-coral'
        );

        stamp(context, flap % 1 < 0.6 ? OPEN : SHUT, x, y);

        context.fillStyle = stage.ink('muted-foreground');

        stamp(context, BODY, x, y);
      }
    },
    step: (seconds, stage) => {
      time += seconds;
      step(seconds, stage);
    },
  };
}
