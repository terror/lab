import { random } from '@/lib/feel/seed';
import { painted, run, stage } from '@/test/scenes';
import { expect, test } from 'vitest';

import { kites } from './kites';

const day = new Date(2026, 0, 1);

const inks = ['spark-coral', 'spark-blue', 'spark-yellow'];

test('typing tugs one kite down, and sending lifts them all', () => {
  const performer = kites(day, random('foo'));
  const still = kites(day, random('foo'));

  const pulled = () => {
    const [moved, rested] = [performer, still].map((each) =>
      inks.map((ink) =>
        Math.min(
          ...painted(each)
            .filter((rect) => rect.ink === ink)
            .map(({ top }) => top)
        )
      )
    );

    return inks.map((_, at) =>
      Math.sign((moved?.[at] ?? 0) - (rested?.[at] ?? 0))
    );
  };

  performer.cue('type', stage);
  run(performer, 0.3);
  run(still, 0.3);

  expect(pulled().toSorted((a, b) => a - b)).toEqual([0, 0, 1]);

  performer.cue('send', stage);
  run(performer, 0.3);
  run(still, 0.3);

  expect(pulled()).toEqual([-1, -1, -1]);
});
