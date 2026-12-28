import { CELL, rangeOf, snap, stamp } from '../pixels';
import type { Performer, Stage } from '../scene';

const LEFT = [
  '   #',
  '  ##',
  ' ###',
  '####',
  ' ###',
  ' ###',
  '  ##',
  '  ##',
  '   #',
];
const RIGHT = [
  '',
  '    #',
  '    ##',
  '    ###',
  '    ##',
  '    ##',
  '    #',
  '    #',
];
const TAIL = 7;
const TUG_REST = 0.18;

const FLEET = [
  { along: 0.13, high: 0.26, hold: 0.03, ink: 'spark-coral' },
  { along: 0.87, high: 0.2, hold: 0.97, ink: 'spark-blue' },
  { along: 0.7, high: 0.08, hold: 0.9, ink: 'spark-yellow' },
];

function drawString(
  context: CanvasRenderingContext2D,
  stage: Stage,
  from: { x: number; y: number },
  hold: number
) {
  const box = stage.box ?? {
    left: 0,
    top: stage.height,
    width: stage.width,
  };

  const x = box.left + hold * box.width;
  const steps = Math.ceil(Math.hypot(x - from.x, box.top - from.y) / CELL);

  context.fillStyle = stage.ink('string');

  for (let step = 0; step < steps; step += 2) {
    const share = step / steps;
    const sag = 26 * Math.sin(Math.PI * share);

    context.fillRect(
      snap(from.x + (x - from.x) * share),
      snap(from.y + (box.top - from.y) * share + sag),
      CELL,
      CELL
    );
  }
}

export function kites(_day: Date, random = Math.random): Performer {
  const between = rangeOf(random);

  const fleet = FLEET.map((kite) => ({
    ...kite,
    phase: random() * 6,
    vx: 0,
    vy: 0,
    x: 0,
    y: 0,
  }));

  let rest = 0;

  function place(kite: (typeof fleet)[number], stage: Stage) {
    const { along, high, phase, x, y } = kite;

    return {
      x: along * stage.width + 12 * Math.sin(0.7 * phase) + x,
      y: high * stage.height + 8 * Math.sin(1.1 * phase) + y,
    };
  }

  return {
    cue: (cue) => {
      if (cue === 'send') {
        for (const kite of fleet) {
          kite.vx += (kite.along < 0.5 ? -1 : 1) * between(20, 90);
          kite.vy -= between(260, 380);
        }

        return;
      }

      const kite = fleet[Math.floor(random() * fleet.length)];

      if (kite && rest <= 0) {
        kite.vy += between(60, 110);
        rest = TUG_REST;
      }
    },
    draw: (context, stage) => {
      for (const kite of fleet) {
        const { x, y } = place(kite, stage);

        drawString(context, stage, { x, y: y + LEFT.length * CELL }, kite.hold);

        context.fillStyle = stage.ink(kite.ink);

        const left = snap(x) - 3 * CELL;
        const top = snap(y);

        stamp(context, LEFT, left, top);

        for (let link = 1; link <= TAIL; link++) {
          const swing = Math.sin(2.4 * kite.phase - 0.8 * link);

          context.fillRect(
            snap(x) + Math.round(1.6 * swing) * CELL,
            top + (LEFT.length + 2 * link - 1) * CELL,
            CELL,
            CELL
          );
        }

        context.globalAlpha = 0.65;

        stamp(context, RIGHT, left, top);

        context.globalAlpha = 1;
      }
    },
    step: (seconds) => {
      rest -= seconds;

      for (const kite of fleet) {
        kite.phase += seconds;
        kite.vx += (-9 * kite.x - 3 * kite.vx) * seconds;
        kite.vy += (-9 * kite.y - 3 * kite.vy) * seconds;
        kite.x += kite.vx * seconds;
        kite.y += kite.vy * seconds;
      }
    },
  };
}
