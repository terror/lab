import { expect, test } from 'vitest';

import {
  type Place,
  type Tile,
  arrange,
  gridFor,
  settle,
  swap,
} from './home-grid';

const wide = gridFor(1300, 400);

const phone = gridFor(342, 400);

function tile(key: string, x: number, y: number, width = 3, height = 3) {
  return { key, place: { height, width, x, y } } satisfies Tile;
}

function spots(places: ReadonlyMap<string, Place>) {
  return Object.fromEntries(
    [...places].map(([key, { height, width, x, y }]) => [
      key,
      [x, y, width, height],
    ])
  );
}

test('the grid lines up with the message box and grows to both sides of it', () => {
  expect({ phone, wide }).toEqual({
    phone: { above: 0, columns: 2, left: 0, stacked: true, step: 179 },
    wide: { above: 3, columns: 10, left: -2, stacked: false, step: 736 / 6 },
  });
});

test('tiles without a place fill the rows under the message box, and stack on a phone', () => {
  const tiles: Tile[] = [
    { key: 'foo', place: null },
    { key: 'bar', place: null },
    { key: 'baz', place: null },
  ];

  expect({
    phone: spots(settle(tiles, phone)),
    wide: spots(settle(tiles, wide)),
  }).toEqual({
    phone: { bar: [0, 3, 2, 3], baz: [0, 6, 2, 3], foo: [0, 0, 2, 3] },
    wide: { bar: [3, 0, 3, 3], baz: [0, 3, 3, 3], foo: [0, 0, 3, 3] },
  });
});

test('a tile can go beside the message box but not over it, and comes back when the page is too narrow', () => {
  const tiles = [tile('foo', -2, -3, 2), tile('bar', 1, -3)];

  expect({
    narrow: spots(settle(tiles, gridFor(720, 400))),
    wide: spots(settle(tiles, wide)),
  }).toEqual({
    narrow: { bar: [1, 3, 3, 3], foo: [0, 0, 2, 3] },
    wide: { bar: [1, 0, 3, 3], foo: [-2, -3, 2, 3] },
  });
});

test('moving a tile makes room for it and keeps only what changed', () => {
  const tiles = [tile('foo', 0, 0), tile('bar', 3, 0), tile('baz', 6, 0, 2)];

  expect(
    spots(
      arrange(tiles, wide, {
        key: 'bar',
        place: { height: 3, width: 3, x: 1, y: 0 },
      })
    )
  ).toEqual({ bar: [1, 0, 3, 3], foo: [0, 3, 3, 3] });
});

test('two tiles trade places on a phone', () => {
  const tiles = [tile('foo', 0, 0), tile('bar', 3, 0), tile('baz', 0, 3)];

  expect({
    down: spots(swap(tiles, 'foo', 1)),
    end: spots(swap(tiles, 'baz', 1)),
  }).toEqual({
    down: { bar: [0, 0, 3, 3], baz: [0, 3, 3, 3], foo: [3, 0, 3, 3] },
    end: {},
  });
});
