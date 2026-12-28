import '@/index.css';
import { painted, run, stage } from '@/test/scenes';
import { expect, test } from 'vitest';

import { inSeason, sceneFor, sceneOptions } from './scenes';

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

function label(day: Date) {
  return sceneFor('auto', day)?.label;
}

test('every month has its own scene from its first day to its last', () => {
  const months = Array.from({ length: 12 }, (_, month) => [
    label(new Date(2028, month, 1)),
    label(new Date(2028, month + 1, 0)),
  ]);

  expect(months).toEqual(
    [
      'Snow',
      'Frost',
      'Sprouts',
      'Rain',
      'Butterflies',
      'Dandelions',
      'Fireflies',
      'Stars',
      'Kites',
      'Bats',
      'Leaves',
      'Snow',
    ].map((name) => [name, name])
  );
});

test('a chosen scene plays all year, and an unknown one follows the season', () => {
  const summer = new Date(2026, 6, 1);

  expect(
    ['none', 'snow', 'foo'].map((choice) => sceneFor(choice, summer)?.label)
  ).toEqual([undefined, 'Snow', 'Fireflies']);
});

test('every scene paints with colors the theme has', async () => {
  const style = getComputedStyle(document.documentElement);
  const inks = new Set<string>();

  for (const { value } of sceneOptions.slice(2)) {
    const load = sceneFor(value, new Date(2026, 0, 1))?.load;
    const performer = (await load?.())?.(new Date(2026, 0, 1));

    if (!performer || value === 'snow') {
      continue;
    }

    run(performer, 20);
    performer.cue('type', stage);
    performer.cue('send', stage);
    run(performer, 0.3);

    for (const { ink } of painted(performer)) {
      inks.add(ink);
    }
  }

  expect(
    [...inks].filter((ink) => style.getPropertyValue(`--${ink}`) === '')
  ).toEqual([]);
});
