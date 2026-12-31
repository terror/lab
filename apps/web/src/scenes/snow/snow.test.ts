import { random } from '@/lib/feel/seed';
import { painted, run, stage } from '@/test/scenes';
import { expect, test } from 'vitest';

import type { Performer } from '../scene';
import { snow } from './snow';

const docked = { ...stage, box: { ...stage.box, top: 360, width: 124 } };

function ledge(performer: Performer) {
  return painted(performer, docked)
    .filter(({ ink }) => ink === 'snow-shade')
    .map(({ bottom, top }) => bottom - top);
}

test('snow builds on the box up to its cap, and sending throws it all off', () => {
  const performer = snow(new Date(2026, 6, 1), random('foo'));

  run(performer, 2000, docked);

  expect(ledge(performer)).toEqual([
    4, 4, 4, 8, 8, 8, 12, 12, 12, 12, 12, 12, 12, 12, 8, 8, 8, 4, 4, 4,
  ]);

  performer.cue('send', docked);

  expect(ledge(performer)).toEqual(Array.from({ length: 20 }, () => 0));
});

function inksOn(month: number, date: number) {
  const performer = snow(new Date(2026, month - 1, date), random('foo'));
  const inks = new Set<string>();

  for (let frame = 0; frame < 200; frame++) {
    run(performer, 5, docked);

    for (const { bottom, ink } of painted(performer, docked)) {
      if (bottom < 300) {
        inks.add(ink);
      }
    }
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
