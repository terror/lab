import type { Performer, Stage } from '../scene';
import { CELL, drawBank, drawGround, groundDepth } from './bank';
import { type Box, fitLedge, ledgeLeft, settle } from './ledge';

const AREA_PER_FLAKE = 26_000;
const MOST_FLAKES = 60;

const GRAVITY = 420;
const CRUMB_LIFE = 1.2;
const SHAKE_REST = 0.4;

const SPARKS = ['spark-coral', 'spark-blue', 'spark-yellow'];

type Flake = {
  drift: number;
  ink: string;
  size: number;
  speed: number;
  x: number;
  y: number;
};

type Crumb = { age: number; vx: number; vy: number; x: number; y: number };

function isNewYear(day: Date) {
  const date = day.getDate();
  const month = day.getMonth();

  return (month === 11 && date === 31) || (month === 0 && date === 1);
}

function snap(value: number) {
  return Math.floor(value / CELL) * CELL;
}

export function snow(day: Date, random = Math.random): Performer {
  const depth = groundDepth(day);
  const sparkle = isNewYear(day) ? 1 / 6 : 0;
  const flakes = new Array<Flake>();
  const ledge = new Array<number>();

  let crumbs = new Array<Crumb>();
  let rest = 0;

  function between(from: number, to: number) {
    return from + random() * (to - from);
  }

  function flakeAt(y: number, { width }: Stage): Flake {
    const near = random() < 0.3;
    const spark = SPARKS[Math.floor((random() / sparkle) * SPARKS.length)];

    return {
      drift: between(-6, 6),
      ink: spark ?? 'snow',
      size: near ? 2 * CELL : CELL,
      speed: near ? between(28, 40) : between(12, 20),
      x: random() * width,
      y,
    };
  }

  function fitFlakes(stage: Stage) {
    const area = stage.width * stage.height;
    const count = Math.min(MOST_FLAKES, Math.round(area / AREA_PER_FLAKE));

    while (flakes.length < count) {
      flakes.push(flakeAt(random() * stage.height, stage));
    }

    flakes.length = count;
  }

  function lands({ size, x, y }: Flake, fallen: number, box: Box) {
    const column = Math.floor((x - ledgeLeft(box)) / CELL);
    const surface = box.top - (ledge[column] ?? -Infinity) * CELL;
    const bottom = y + size;

    if (bottom < surface || bottom - fallen >= surface) {
      return false;
    }

    for (let cell = 0; cell < size / CELL; cell++) {
      settle(ledge, column + cell);
    }

    return true;
  }

  function fall(seconds: number, stage: Stage) {
    for (const [index, flake] of flakes.entries()) {
      const fallen = flake.speed * seconds;

      flake.x = (flake.x + flake.drift * seconds + stage.width) % stage.width;
      flake.y += fallen;

      const landed = stage.box && lands(flake, fallen, stage.box);

      if (landed || flake.y > stage.height) {
        flakes[index] = flakeAt(-2 * CELL, stage);
      }
    }
  }

  function scatter(seconds: number) {
    for (const crumb of crumbs) {
      crumb.age += seconds;
      crumb.vy += GRAVITY * seconds;
      crumb.x += crumb.vx * seconds;
      crumb.y += crumb.vy * seconds;
    }

    if (crumbs.length > 0) {
      crumbs = crumbs.filter(({ age }) => age < CRUMB_LIFE);
    }
  }

  function loosen(column: number, box: Box, push: number, lift: number) {
    const height = ledge[column];

    if (!height) {
      return;
    }

    for (let level = 1; level <= height; level++) {
      crumbs.push({
        age: 0,
        vx: push + between(-25, 25),
        vy: -between(lift / 2, lift),
        x: ledgeLeft(box) + column * CELL,
        y: box.top - level * CELL,
      });
    }

    ledge[column] = 0;
  }

  function shake(box: Box) {
    const from = Math.floor(random() * ledge.length);
    const column = ledge.findIndex((height, at) => at >= from && height > 0);

    if (rest > 0 || column < 0) {
      return;
    }

    loosen(column, box, 0, 130);
    loosen(column + 1, box, 0, 130);
    rest = SHAKE_REST;
  }

  function burst(box: Box) {
    for (const column of ledge.keys()) {
      loosen(column, box, ((2 * column) / ledge.length - 1) * 130, 210);
    }
  }

  return {
    cue: (cue, { box }) => {
      if (!box) {
        return;
      }

      if (cue === 'send') {
        burst(box);
      } else {
        shake(box);
      }
    },
    draw: (context, stage) => {
      for (const { ink, size, x, y } of flakes) {
        context.fillStyle = stage.ink(ink);
        context.fillRect(snap(x), snap(y), size, size);
      }

      drawGround(context, stage, depth);

      if (stage.box) {
        drawBank(context, stage, {
          base: Math.round(stage.box.top),
          count: ledge.length,
          heightAt: (column) => ledge[column] ?? 0,
          left: ledgeLeft(stage.box),
        });
      }

      context.fillStyle = stage.ink('snow');

      for (const { age, x, y } of crumbs) {
        context.globalAlpha = Math.ceil(4 * (1 - age / CRUMB_LIFE)) / 4;
        context.fillRect(snap(x), snap(y), CELL, CELL);
      }

      context.globalAlpha = 1;
    },
    step: (seconds, stage) => {
      rest -= seconds;
      fitFlakes(stage);

      if (stage.box) {
        fitLedge(ledge, stage.box, random);
      }

      fall(seconds, stage);
      scatter(seconds);
    },
  };
}
