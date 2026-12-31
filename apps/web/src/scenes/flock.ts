import { type Box, rangeOf, snap } from './pixels';
import type { Cue, Stage } from './scene';

const NEAR = 6;
const HURRY = 3.5;
const STARTLE_REST = 0.5;

type Flyer = {
  away: number;
  beat: number;
  hurry: number;
  perch: number;
  perched: boolean;
  stay: number;
  toX: number;
  toY: number;
  x: number;
  y: number;
};

type Habits = {
  count: number;
  perchAt: (box: Box, along: number) => { x: number; y: number };
  random: () => number;
  speed: number;
};

export function flock({ count, perchAt, random, speed }: Habits) {
  const between = rangeOf(random);
  const flyers = new Array<Flyer>();

  let rest = 0;

  function wander(flyer: Flyer, { height, width }: Stage) {
    flyer.hurry = 1;
    flyer.toX = random() * width;
    flyer.toY = random() * height * 0.8;
  }

  function hatch(stage: Stage): Flyer {
    return {
      away: between(2, 12),
      beat: random(),
      hurry: 1,
      perch: (flyers.length + between(0.2, 0.8)) / count,
      perched: random() < 0.6,
      stay: between(8, 30),
      toX: random() * stage.width,
      toY: random() * stage.height * 0.8,
      x: random() * stage.width,
      y: random() * stage.height * 0.8,
    };
  }

  function launch(flyer: Flyer, stage: Stage) {
    wander(flyer, stage);

    flyer.away = between(5, 14);
    flyer.perched = false;
  }

  function fly(flyer: Flyer, seconds: number, stage: Stage) {
    const perch = stage.box && perchAt(stage.box, flyer.perch);

    if (flyer.perched && perch) {
      flyer.x = perch.x;
      flyer.y = perch.y;
      flyer.stay -= seconds;

      if (flyer.stay <= 0) {
        launch(flyer, stage);
      }

      return;
    }

    flyer.away -= seconds;
    flyer.beat += seconds;
    flyer.perched = false;

    const home = flyer.away <= 0 ? perch : undefined;
    const { x, y } = home ?? { x: flyer.toX, y: flyer.toY };
    const distance = Math.hypot(x - flyer.x, y - flyer.y);

    if (distance > NEAR) {
      const share = Math.min(1, (speed * flyer.hurry * seconds) / distance);

      flyer.x += (x - flyer.x) * share;
      flyer.y += (y - flyer.y) * share;
      flyer.y += Math.sin(flyer.beat * 7) * 26 * seconds;
    } else if (home) {
      flyer.perched = true;
      flyer.stay = between(8, 30);
    } else {
      wander(flyer, stage);
    }
  }

  function scatter(stage: Stage) {
    for (const flyer of flyers) {
      launch(flyer, stage);

      flyer.hurry = HURRY;
      flyer.toY = -60;
    }
  }

  function startle(stage: Stage) {
    const perched = flyers.filter((flyer) => flyer.perched);
    const flyer = perched[Math.floor(random() * perched.length)];

    if (flyer && rest <= 0) {
      launch(flyer, stage);
      rest = STARTLE_REST;
    }
  }

  return {
    cue: (cue: Cue, stage: Stage) => {
      if (cue === 'send') {
        scatter(stage);
      } else {
        startle(stage);
      }
    },
    each: () =>
      flyers.map(({ beat, perched, x, y }) => ({
        beat,
        perched,
        x: perched ? Math.round(x) : snap(x),
        y: perched ? Math.round(y) : snap(y),
      })),
    step: (seconds: number, stage: Stage) => {
      rest -= seconds;

      while (flyers.length < count) {
        flyers.push(hatch(stage));
      }

      for (const flyer of flyers) {
        fly(flyer, seconds, stage);
      }
    },
  };
}
