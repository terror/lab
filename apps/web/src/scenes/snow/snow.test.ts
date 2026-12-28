import { random } from '@/lib/feel/seed';
import { expect, test } from 'vitest';

import type { Performer, Stage } from '../scene';
import { snow } from './snow';

const stage: Stage = {
  box: { height: 40, left: 100, top: 360, width: 124 },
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
  const ledge = new Array<number>();
  const inks = new Array<string>();

  const context = {
    beginPath: () => {},
    fill: () => {},
    fillRect: () => inks.push(context.fillStyle),
    fillStyle: '',
    rect: (_x: number, _y: number, _width: number, height: number) => {
      if (context.fillStyle === 'snow-shade') {
        ledge.push(height);
      }
    },
  };

  performer.draw(context as unknown as CanvasRenderingContext2D, stage);

  return { inks, ledge };
}

test('snow builds on the box up to its cap, and sending throws it all off', () => {
  const performer = snow(new Date(2026, 6, 1), random('foo'));

  run(performer, 2000);

  expect(drawn(performer).ledge).toEqual([
    4, 4, 4, 8, 8, 8, 12, 12, 12, 12, 12, 12, 12, 12, 8, 8, 8, 4, 4, 4,
  ]);

  performer.cue('send', stage);

  expect(drawn(performer).ledge).toEqual(Array.from({ length: 20 }, () => 0));
});

function inksOn(month: number, date: number) {
  const performer = snow(new Date(2026, month - 1, date), random('foo'));
  const inks = new Set<string>();

  for (let frame = 0; frame < 200; frame++) {
    run(performer, 5);
    drawn(performer).inks.forEach((ink) => inks.add(ink));
  }

  return [...inks].toSorted();
}

test('flakes take the spark colors only on the two days of the new year', () => {
  const sparks = ['snow', 'spark-blue', 'spark-coral', 'spark-yellow'];

  expect(inksOn(12, 30)).toEqual(['snow']);
  expect(inksOn(12, 31)).toEqual(sparks);
  expect(inksOn(1, 1)).toEqual(sparks);
  expect(inksOn(1, 2)).toEqual(['snow']);
});
