import { type Box, CELL, snap, topEdge } from '../pixels';
import type { Performer, Stage } from '../scene';

const AREA_PER_BEAD = 13_000;
const MOST_BEADS = 90;
const RIPE = 3;

const SMEAR_LIFE = 2.4;
const TIP_REST = 0.12;
const SPILL = 3;
const FLOOD = 5;

type Bead = { growth: number; size: number; x: number; y: number };

type Runner = { pause: number; speed: number; x: number; y: number };

type Smear = { age: number; x: number; y: number };

export function rain(_day: Date, random = Math.random): Performer {
  const beads = new Array<Bead>();
  const rim = new Array<number>();

  let runners = new Array<Runner>();
  let smears = new Array<Smear>();
  let rest = 0;
  let brimming = 0;

  function between(from: number, to: number) {
    return from + random() * (to - from);
  }

  function bead({ height, width }: Stage, size: number): Bead {
    return {
      growth: between(0.02, 0.09),
      size,
      x: snap(random() * width),
      y: snap(random() * height),
    };
  }

  function run(x: number, y: number, pause = 0) {
    runners.push({ pause, speed: between(70, 150), x: snap(x), y });
  }

  function fit(stage: Stage) {
    const count = Math.min(
      MOST_BEADS,
      Math.round((stage.width * stage.height) / AREA_PER_BEAD)
    );

    beads.length = Math.min(beads.length, count);

    while (beads.length < count) {
      beads.push(bead(stage, random() * RIPE));
    }

    const columns = stage.box ? topEdge(stage.box).count : 0;

    while (rim.length < columns) {
      rim.push(random() < 0.3 ? 1 : 0);
    }

    rim.length = columns;
  }

  function grow(seconds: number, stage: Stage) {
    for (const [index, each] of beads.entries()) {
      each.size += each.growth * seconds;

      if (each.size >= RIPE) {
        run(each.x, each.y);
        beads[index] = bead(stage, 0);
      }
    }
  }

  function collect(column: number) {
    const near = [...rim.keys()]
      .filter((at) => rim[at] === 0)
      .toSorted((a, b) => Math.abs(a - column) - Math.abs(b - column))
      .slice(0, 3);

    for (const at of near) {
      rim[at] = 1;
    }
  }

  function catches(box: Box, { x, y }: Runner, distance: number) {
    const { count, left } = topEdge(box);
    const column = Math.floor((x - left) / CELL);

    if (column < 0 || column >= count || y > box.top) {
      return false;
    }

    if (y + distance + RIPE * CELL < box.top) {
      return false;
    }

    collect(column);

    return true;
  }

  function slide(runner: Runner, seconds: number, stage: Stage) {
    runner.pause -= seconds;

    if (runner.pause > 0) {
      return true;
    }

    const distance = runner.speed * seconds;

    if (stage.box && catches(stage.box, runner, distance)) {
      return false;
    }

    if (snap(runner.y + distance) > snap(runner.y) && random() < 0.6) {
      smears.push({ age: 0, x: runner.x, y: snap(runner.y) });
    }

    runner.y += distance;

    for (const [index, { x, y }] of beads.entries()) {
      if (Math.abs(x - runner.x) <= CELL && Math.abs(y - runner.y) <= CELL) {
        beads[index] = bead(stage, 0);
      }
    }

    if (random() < 0.9 * seconds) {
      runner.pause = between(0.2, 0.9);
      runner.x += random() < 0.5 ? -CELL : CELL;
    }

    return runner.y < stage.height;
  }

  function spill(box: Box, side: 'left' | 'right', pause = 0) {
    const gap = CELL * Math.floor(between(1, 4));

    const x =
      side === 'left' ? box.left - gap - CELL : box.left + box.width + gap;

    run(x, box.top + between(0, box.height / 3), pause);
  }

  function tip({ box }: Stage) {
    if (!box || rest > 0) {
      return;
    }

    rest = TIP_REST;

    brimming += rim.pop() ?? 0;
    rim.unshift(0);

    if (brimming >= SPILL) {
      brimming = 0;
      spill(box, 'right');
    }
  }

  function flood({ box }: Stage) {
    if (!box) {
      return;
    }

    rim.fill(0);

    for (let drop = 0; drop < FLOOD; drop++) {
      spill(box, 'left', drop * 0.08);
      spill(box, 'right', drop * 0.08);
    }
  }

  return {
    cue: (cue, stage) => {
      if (cue === 'send') {
        flood(stage);
      } else {
        tip(stage);
      }
    },
    draw: (context, stage) => {
      context.fillStyle = stage.ink('rain-shade');

      for (const { age, x, y } of smears) {
        context.globalAlpha = Math.ceil(4 * (1 - age / SMEAR_LIFE)) / 4;
        context.fillRect(x, y, CELL, CELL);
      }

      context.globalAlpha = 1;
      context.fillStyle = stage.ink('rain');

      for (const { size, x, y } of beads) {
        const side = Math.floor(size) * CELL;

        context.fillRect(x, y, side && CELL, side);
      }

      for (const { x, y } of runners) {
        context.fillRect(x, snap(y), CELL, RIPE * CELL);
        context.fillRect(x - CELL, snap(y) + CELL, 3 * CELL, CELL * 2);
      }

      if (stage.box) {
        const { left } = topEdge(stage.box);
        const top = Math.round(stage.box.top) - CELL;

        for (const [column, height] of rim.entries()) {
          context.fillRect(left + column * CELL, top, height * CELL, CELL);
        }
      }
    },
    step: (seconds, stage) => {
      rest -= seconds;

      fit(stage);
      grow(seconds, stage);

      runners = runners.filter((runner) => slide(runner, seconds, stage));

      for (const smear of smears) {
        smear.age += seconds;
      }

      smears = smears.filter(({ age }) => age < SMEAR_LIFE);
    },
  };
}
