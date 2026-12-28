import { random } from '@/lib/feel/seed';
import { expect, test } from 'vitest';

import type { Performer, Stage } from '../scene';
import { rain } from './rain';

const stage: Stage = {
  box: { height: 40, left: 100, top: 200, width: 84 },
  height: 400,
  ink: (token) => token,
  width: 400,
};

function run(performer: Performer, seconds: number) {
  for (let step = 0; step < seconds * 10; step++) {
    performer.step(0.1, stage);
  }
}

function drawn(performer: Performer) {
  const rects = new Array<number[]>();

  const context = {
    fillRect: (...rect: number[]) => rects.push(rect),
  };

  performer.draw(context as unknown as CanvasRenderingContext2D, stage);

  return {
    rim: rects.slice(-10).map(([, , width]) => width),
    spilled: rects.filter(
      ([x = 0, , , height]) => x > 184 && x < 204 && height === 12
    ).length,
  };
}

const full = Array.from({ length: 10 }, () => 4);
const dry = Array.from({ length: 10 }, () => 0);

test('rain fills the rim of the box, typing tips it over the right edge, and sending empties it', () => {
  const performer = rain(new Date(2026, 3, 1), random('foo'));

  run(performer, 600);

  expect(drawn(performer).rim).toEqual(full);

  const before = drawn(performer).spilled;

  for (let key = 0; key < 3; key++) {
    performer.cue('type', stage);
    run(performer, 0.2);
  }

  expect(drawn(performer).spilled).toBe(before + 1);

  performer.cue('send', stage);

  expect(drawn(performer).rim).toEqual(dry);
});
