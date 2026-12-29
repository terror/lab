import { expect, test } from 'vitest';

import {
  type Area,
  type Places,
  type Rect,
  type Tile,
  arrange,
  nudge,
  resist,
  settle,
  snap,
  snapSize,
} from './home-layout';

const wide: Area = {
  blocks: [
    { height: 100, width: 736, x: 0, y: -120 },
    { height: 150, width: 560, x: 88, y: -300 },
  ],
  left: -300,
  phone: false,
  right: 1036,
  top: -400,
};

const phone: Area = { blocks: [], left: 0, phone: true, right: 360, top: 0 };

function box(x: number, y: number, width = 360, height = 200): Rect {
  return { height, width, x, y };
}

function tile(key: string, rect: Rect | null, width = 360): Tile {
  return { key, rect, size: { height: 200, width } };
}

function spots(places: Places) {
  return Object.fromEntries(
    [...places].map(([key, { height, width, x, y }]) => [
      key,
      [x, y, width, height],
    ])
  );
}

test('apps without a spot fill the rows under the message box, one to a row on a phone', () => {
  const tiles = ['foo', 'bar', 'baz'].map((key) => tile(key, null));

  expect({
    phone: spots(settle(tiles, phone)),
    wide: spots(settle(tiles, wide)),
  }).toEqual({
    phone: {
      bar: [0, 216, 360, 200],
      baz: [0, 432, 360, 200],
      foo: [0, 0, 360, 200],
    },
    wide: {
      bar: [376, 0, 360, 200],
      baz: [0, 216, 360, 200],
      foo: [0, 0, 360, 200],
    },
  });
});

test('an app goes exactly where it is put, and to the nearest free spot when that is taken', () => {
  const tiles = [tile('foo', box(0, 0)), tile('bar', box(400, 0))];

  const put = (rect: Rect) =>
    spots(arrange(tiles, wide, { key: 'foo', rect, yields: true }));

  expect({
    beside: put(box(-291, -137, 200)),
    far: put(box(2000, 303)),
    free: put(box(13, 507)),
    heading: put(box(200, -260)),
    messageBox: put(box(13, -60)),
    onAnother: put(box(380, 30)),
  }).toEqual({
    beside: { foo: [-291, -137, 200, 200] },
    far: { foo: [676, 303, 360, 200] },
    free: { foo: [13, 507, 360, 200] },
    heading: { foo: [24, -4, 360, 200] },
    messageBox: { foo: [13, -4, 360, 200] },
    onAnother: { foo: [380, 216, 360, 200] },
  });
});

test('apps make room for one that grows, or that is dragged on a phone', () => {
  const tiles = [
    tile('foo', box(0, 0)),
    tile('bar', box(0, 216)),
    tile('baz', box(0, 432)),
  ];

  expect({
    dragged: spots(
      arrange(tiles, phone, { key: 'foo', rect: box(20, 230), yields: false })
    ),
    grown: spots(
      arrange(tiles, wide, {
        key: 'foo',
        rect: box(0, 0, 360, 300),
        yields: false,
      })
    ),
  }).toEqual({
    dragged: {
      bar: [0, 14, 360, 200],
      baz: [0, 446, 360, 200],
      foo: [0, 230, 360, 200],
    },
    grown: {
      bar: [0, 316, 360, 200],
      baz: [0, 532, 360, 200],
      foo: [0, 0, 360, 300],
    },
  });
});

test('an app lines up with what is close to it, and shows how', () => {
  const others = [box(0, 0)];

  expect({
    beside: snap(box(379, 5), others, wide),
    corner: snapSize(box(0, 300, 355, 100), { x: 1, y: 1 }, others, wide),
    edge: snapSize(box(365, 300, 200, 100), { x: -1, y: 0 }, others, wide),
    far: snap(box(500, 40), others, wide),
  }).toEqual({
    beside: {
      guides: [{ at: 0, axis: 'y', from: 0, to: 736 }],
      rect: box(376, 0),
    },
    corner: {
      guides: [{ at: 360, axis: 'x', from: 0, to: 400 }],
      rect: box(0, 300, 360, 100),
    },
    edge: {
      guides: [{ at: 360, axis: 'x', from: 0, to: 400 }],
      rect: box(360, 300, 205, 100),
    },
    far: { guides: [], rect: box(500, 40) },
  });
});

test('an app moves from its menu, past others in its way', () => {
  const tiles = [tile('foo', box(0, 0)), tile('bar', box(0, 216))];

  expect({
    end: spots(nudge(tiles, phone, 'bar', 'down')),
    past: spots(nudge(tiles, wide, 'foo', 'down')),
    step: spots(nudge(tiles, wide, 'foo', 'right')),
    traded: spots(nudge(tiles, phone, 'foo', 'down')),
  }).toEqual({
    end: {},
    past: { foo: [0, 432, 360, 200] },
    step: { foo: [64, 0, 360, 200] },
    traded: { bar: [0, 0, 360, 200], foo: [0, 216, 360, 200] },
  });
});

test('a size gives a little past its limits', () => {
  expect(
    [50, 100, 200, 300, 348, 10_300].map((value) =>
      Math.round(resist(value, 100, 300))
    )
  ).toEqual([76, 100, 200, 300, 324, 348]);
});
