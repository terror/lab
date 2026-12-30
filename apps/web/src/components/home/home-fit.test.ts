import type { HomeApp } from '@/lib/data/home-apps';
import { homeSizes } from '@lab/protocol/home';
import { expect, test } from 'vitest';

import { tilesOf } from './home-fit';
import { settle } from './home-layout';

test('apps Lab arranged fill rows in order at the size it chose', () => {
  const { small, wide } = homeSizes;

  const apps = [wide, small, small, small].map((size, index) => ({
    artifactId: 'foo',
    conversationId: (index + 1) as HomeApp['conversationId'],
    size,
    spots: { phone: null, wide: null },
    title: 'bar',
  }));

  const placesOn = (phone: boolean) => {
    const area = {
      blocks: [],
      left: phone ? 0 : -300,
      phone,
      right: phone ? 360 : 1036,
      top: 0,
    };

    return [...settle(tilesOf(apps, area, {}), area).values()].map(
      ({ height, width, x, y }) => [x, y, width, height]
    );
  };

  expect({ phone: placesOn(true), wide: placesOn(false) }).toEqual({
    phone: [
      [0, 0, 360, 360],
      [0, 376, 172, 232],
      [188, 376, 172, 232],
      [0, 624, 172, 232],
    ],
    wide: [
      [0, 0, 736, 360],
      [0, 376, 232, 232],
      [248, 376, 232, 232],
      [496, 376, 232, 232],
    ],
  });
});
