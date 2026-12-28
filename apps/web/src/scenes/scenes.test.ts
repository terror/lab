import { expect, test } from 'vitest';

import { inSeason, sceneFor } from './scenes';
import { scene } from './snow/scene';

function check(
  season: { from: number; to: number },
  inside: Date[],
  outside: Date[]
) {
  expect(
    [...inside, ...outside].filter((day) => inSeason(season, day))
  ).toEqual(inside);
}

test('a season includes both of its edges', () => {
  check(
    { from: 1201, to: 131 },
    [new Date(2026, 11, 1), new Date(2027, 0, 31)],
    [new Date(2026, 10, 30), new Date(2027, 1, 1)]
  );

  check(
    { from: 301, to: 531 },
    [new Date(2026, 2, 1), new Date(2026, 4, 31)],
    [new Date(2026, 1, 28), new Date(2026, 5, 1)]
  );
});

test('a scene follows the season unless one is chosen', () => {
  const winter = new Date(2026, 11, 25);
  const summer = new Date(2026, 6, 1);

  expect([
    sceneFor('auto', winter),
    sceneFor('auto', summer),
    sceneFor('none', winter),
    sceneFor('snow', summer),
    sceneFor('foo', winter),
    sceneFor('foo', summer),
  ]).toEqual([scene, undefined, undefined, scene, scene, undefined]);
});
