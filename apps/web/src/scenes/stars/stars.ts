import { CELL, fade, rangeOf, snap } from '../pixels';
import type { Performer, Stage } from '../scene';

const AREA_PER_STAR = 11_000;
const MOST_STARS = 110;
const SHINE = 0.9;
const SHINE_REST = 0.08;
const TRAIL = 14;

type Star = {
  alongX: number;
  alongY: number;
  phase: number;
  rate: number;
  shine: number;
};

type Meteor = { vx: number; vy: number; x: number; y: number };

function isShower(day: Date) {
  const date = day.getDate();

  return day.getMonth() === 7 && date >= 11 && date <= 13;
}

export function stars(day: Date, random = Math.random): Performer {
  const between = rangeOf(random);
  const sky = new Array<Star>();
  const [soonest, latest] = isShower(day) ? [1, 4] : [7, 18];

  let meteors = new Array<Meteor>();
  let next = between(1, latest);
  let rest = 0;

  function fit({ height, width }: Stage) {
    const area = height * width;
    const count = Math.min(MOST_STARS, Math.round(area / AREA_PER_STAR));

    while (sky.length < count) {
      sky.push({
        alongX: random(),
        alongY: random(),
        phase: random() * 6,
        rate: between(0.4, 1.5),
        shine: 0,
      });
    }

    sky.length = count;
  }

  function shoot(x: number, y: number, side: -1 | 1, rise: -1 | 1) {
    meteors.push({
      vx: side * between(420, 620),
      vy: rise * between(170, 280),
      x,
      y,
    });
  }

  function fall({ height, width }: Stage) {
    const side = random() < 0.5 ? -1 : 1;
    const x = width * (side === 1 ? between(0, 0.5) : between(0.5, 1));

    shoot(x, height * between(0, 0.25), side, 1);
  }

  return {
    cue: (cue, { box, width }) => {
      if (cue === 'type') {
        const star = sky[Math.floor(random() * sky.length)];

        if (star && rest <= 0) {
          star.shine = SHINE;
          rest = SHINE_REST;
        }

        return;
      }

      const y = box?.top ?? 0;

      shoot(width * 0.35, y, -1, -1);
      shoot(width * 0.5, y, 1, -1);
      shoot(width * 0.65, y, 1, -1);
    },
    draw: (context, stage) => {
      for (const { alongX, alongY, phase, shine } of sky) {
        const x = snap(alongX * stage.width);
        const y = snap(alongY * stage.height);

        fade(context, shine > 0 ? 1 : 0.65 + 0.35 * Math.sin(phase));
        context.fillStyle = stage.ink(shine > 0 ? 'spark-yellow' : 'star');
        context.fillRect(x, y, CELL, CELL);

        if (shine > 0) {
          fade(context, shine / SHINE);
          context.fillRect(x - CELL, y, 3 * CELL, CELL);
          context.fillRect(x, y - CELL, CELL, 3 * CELL);
        }
      }

      for (const { vx, vy, x, y } of meteors) {
        const speed = Math.hypot(vx, vy);

        context.fillStyle = stage.ink('spark-yellow');

        for (let back = 0; back < TRAIL; back++) {
          const away = (back * CELL) / speed;

          fade(context, 1 - back / TRAIL);
          context.fillRect(
            snap(x - vx * away),
            snap(y - vy * away),
            CELL,
            CELL
          );
        }
      }

      context.globalAlpha = 1;
    },
    step: (seconds, stage) => {
      next -= seconds;
      rest -= seconds;

      fit(stage);

      if (next <= 0) {
        next = between(soonest, latest);
        fall(stage);
      }

      for (const star of sky) {
        star.phase += star.rate * seconds;
        star.shine -= seconds;
      }

      for (const meteor of meteors) {
        meteor.x += meteor.vx * seconds;
        meteor.y += meteor.vy * seconds;
      }

      const margin = TRAIL * CELL;

      meteors = meteors.filter(
        ({ x, y }) =>
          x > -margin &&
          x < stage.width + margin &&
          y > -margin &&
          y < stage.height + margin
      );
    },
  };
}
