export const GAP = 16;

export const CENTER = 736;

export const HALF = (CENTER - GAP) / 2;

export const SMALLEST = { height: 100, width: 160 };

const CLEAR = 8;

const NUDGE = 64;

const NUDGES = 20;

const REACH = { free: 8, phone: 20 };

export type Point = { x: number; y: number };

export type Size = { height: number; width: number };

export type Rect = Point & Size;

export type Tile = { key: string; rect: Rect | null; size: Size };

export type Area = {
  blocks: readonly Rect[];
  left: number;
  phone: boolean;
  right: number;
  top: number;
};

export type Held = { key: string; rect: Rect; yields: boolean };

export type Places = ReadonlyMap<string, Rect>;

type Axis = keyof Point;

export type Guide = { at: number; axis: Axis; from: number; to: number };

const sides = { x: 'width', y: 'height' } as const;

const crossing = { x: 'y', y: 'x' } as const;

const ways = {
  down: { axis: 'y', sign: 1 },
  left: { axis: 'x', sign: -1 },
  right: { axis: 'x', sign: 1 },
  up: { axis: 'y', sign: -1 },
} as const;

export type Direction = keyof typeof ways;

function end(rect: Rect, axis: Axis) {
  return rect[axis] + rect[sides[axis]];
}

function meets(a: Rect, b: Rect, axis: Axis, gap = 0) {
  return a[axis] < end(b, axis) + gap && b[axis] < end(a, axis) + gap;
}

function isClear(rect: Rect, taken: readonly Rect[]) {
  return !taken.some(
    (other) => meets(rect, other, 'x', CLEAR) && meets(rect, other, 'y', CLEAR)
  );
}

export function fit(rect: Rect, { left, phone, right, top }: Area): Rect {
  const y = Math.max(rect.y, top);

  if (phone) {
    const half = (right - GAP) / 2;
    const full = rect.width > right * 0.6;
    const second = !full && rect.x + rect.width / 2 > right / 2;

    return {
      ...rect,
      width: full ? right : half,
      x: second ? half + GAP : 0,
      y,
    };
  }

  const width = Math.min(rect.width, right - left);

  return {
    ...rect,
    width,
    x: Math.min(Math.max(rect.x, left), right - width),
    y,
  };
}

function nearest(rect: Rect, taken: readonly Rect[], area: Area): Rect {
  if (isClear(rect, taken)) {
    return rect;
  }

  const around = (axis: Axis, least: number, most: number) =>
    [
      rect[axis],
      ...taken.flatMap((other) => [
        other[axis] - rect[sides[axis]] - GAP,
        end(other, axis) + GAP,
      ]),
    ].filter((at) => at >= least && at <= most);

  const columns = area.phone
    ? [rect.x]
    : around('x', area.left, area.right - rect.width);

  const spots = around('y', area.top, Infinity).flatMap((y) =>
    columns.map((x) => ({ ...rect, x, y }))
  );

  const far = (spot: Rect) => Math.hypot(spot.x - rect.x, spot.y - rect.y);

  return spots
    .filter((spot) => isClear(spot, taken))
    .reduce((best, spot) => (far(spot) < far(best) ? spot : best));
}

function firstSpot(size: Size, taken: readonly Rect[], area: Area): Rect {
  const right = Math.min(area.right, CENTER);

  const rows = [0, ...taken.map((other) => end(other, 'y') + GAP)]
    .filter((y) => y >= 0)
    .toSorted((a, b) => a - b);

  const columns = [
    0,
    (right + GAP) / 2,
    ...taken.map((other) => end(other, 'x') + GAP),
  ]
    .filter((x) => x >= 0)
    .toSorted((a, b) => a - b);

  const spots = rows.flatMap((y) =>
    columns.map((x) => fit({ ...size, x, y }, area))
  );

  const spot = spots.find(
    (rect) => end(rect, 'x') <= right + 1 && isClear(rect, taken)
  );

  return spot ?? { ...size, x: 0, y: rows.at(-1) ?? 0 };
}

function inOrder(tiles: readonly Tile[]) {
  const at = ({ rect }: Tile) => rect ?? { x: 0, y: Infinity };

  return tiles.toSorted((a, b) => {
    const [first, second] = [at(a), at(b)];

    return first.y === second.y ? first.x - second.x : first.y - second.y;
  });
}

export function settle(
  tiles: readonly Tile[],
  area: Area,
  held?: Held
): Places {
  const places = new Map<string, Rect>();

  for (const { key, rect, size } of inOrder(tiles)) {
    const taken = [...area.blocks, ...places.values()];

    places.set(
      key,
      rect
        ? nearest(fit({ ...rect, height: size.height }, area), taken, area)
        : firstSpot(size, taken, area)
    );
  }

  if (!held) {
    return places;
  }

  const rect = fit(held.rect, area);
  const others = [...places].filter(([key]) => key !== held.key);

  if (held.yields) {
    const taken = [...area.blocks, ...others.map(([, other]) => other)];

    return new Map([...others, [held.key, nearest(rect, taken, area)]]);
  }

  const moved = new Map([[held.key, nearest(rect, area.blocks, area)]]);

  for (const [key, other] of others) {
    moved.set(key, nearest(other, [...area.blocks, ...moved.values()], area));
  }

  return moved;
}

export function isSame(a: Rect | undefined, b: Rect) {
  return (
    a !== undefined &&
    Math.abs(a.x - b.x) < 1 &&
    Math.abs(a.y - b.y) < 1 &&
    Math.abs(a.width - b.width) < 1 &&
    Math.abs(a.height - b.height) < 1
  );
}

export function arrange(
  tiles: readonly Tile[],
  area: Area,
  held: Held
): Places {
  const before = settle(tiles, area);
  const after = settle(tiles, area, held);

  return new Map(
    tiles.flatMap(({ key, rect }) => {
      const next = after.get(key);

      return next &&
        (key === held.key || !rect || !isSame(before.get(key), next))
        ? [[key, next] as const]
        : [];
    })
  );
}

function trade(
  from: Rect,
  others: readonly Rect[],
  direction: 'down' | 'up'
): Rect | undefined {
  const inColumn = others
    .filter((other) => meets(from, other, 'x'))
    .toSorted((a, b) => a.y - b.y);

  if (direction === 'up') {
    const above = inColumn.findLast(({ y }) => y < from.y);

    return above && { ...from, y: above.y };
  }

  const below = inColumn.find(({ y }) => y > from.y);

  return below && { ...from, y: end(below, 'y') - from.height };
}

export function nudge(
  tiles: readonly Tile[],
  area: Area,
  key: string,
  direction: Direction
): Places {
  const before = settle(tiles, area);
  const from = before.get(key);

  if (!from) {
    return new Map();
  }

  const others = [...before].flatMap(([other, rect]) =>
    other === key ? [] : [rect]
  );

  if (area.phone && (direction === 'down' || direction === 'up')) {
    const rect = trade(from, others, direction);

    return rect
      ? arrange(tiles, area, { key, rect, yields: false })
      : new Map();
  }

  const { axis, sign } = ways[direction];

  const held = Array.from({ length: NUDGES }, (_, count) => ({
    key,
    rect: { ...from, [axis]: from[axis] + sign * NUDGE * (count + 1) },
    yields: true,
  })).find((option) => {
    const to = settle(tiles, area, option).get(key);

    return (
      to &&
      sign * (to[axis] - from[axis]) > CLEAR &&
      Math.abs(to[crossing[axis]] - from[crossing[axis]]) < NUDGE
    );
  });

  return held ? arrange(tiles, area, held) : new Map();
}

type Pull = { line?: { at: number; other: Rect }; to: number };

function pulls(rect: Rect, others: readonly Rect[], axis: Axis): Pull[] {
  const size = rect[sides[axis]];

  return others.flatMap((other) => {
    const [first, last] = [other[axis], end(other, axis)];
    const middle = (first + last) / 2;

    return [
      { line: { at: first, other }, to: first },
      { line: { at: last, other }, to: last - size },
      { line: { at: middle, other }, to: middle - size / 2 },
      ...(meets(rect, other, crossing[axis])
        ? [{ to: last + GAP }, { to: first - GAP - size }]
        : []),
    ];
  });
}

function strongest(
  rect: Rect,
  options: readonly Pull[],
  axis: Axis,
  reach: number
) {
  const far = ({ to }: Pull) => Math.abs(to - rect[axis]);

  return options
    .filter((pull) => far(pull) <= reach)
    .toSorted((a, b) => far(a) - far(b))
    .at(0);
}

function guideFor(rect: Rect, axis: Axis, pull?: Pull): Guide[] {
  if (!pull?.line) {
    return [];
  }

  const { at, other } = pull.line;
  const cross = crossing[axis];

  return [
    {
      at,
      axis,
      from: Math.min(rect[cross], other[cross]),
      to: Math.max(end(rect, cross), end(other, cross)),
    },
  ];
}

export function snap(rect: Rect, others: readonly Rect[], area: Area) {
  const reach = area.phone ? REACH.phone : REACH.free;

  const across = area.phone
    ? undefined
    : strongest(rect, pulls(rect, others, 'x'), 'x', reach);

  const down = strongest(
    rect,
    [...pulls(rect, others, 'y'), { to: 0 }],
    'y',
    reach
  );

  const snapped = { ...rect, x: across?.to ?? rect.x, y: down?.to ?? rect.y };

  return {
    guides: area.phone
      ? []
      : [...guideFor(snapped, 'x', across), ...guideFor(snapped, 'y', down)],
    rect: snapped,
  };
}

export type Edge = { x: -1 | 0 | 1; y: -1 | 0 | 1 };

function edgeAt(rect: Rect, axis: Axis, side: -1 | 0 | 1) {
  return side < 0 ? rect[axis] : end(rect, axis);
}

export function pullEdge(rect: Rect, edge: Edge, to: Partial<Size>): Rect {
  const height = to.height ?? rect.height;
  const width = to.width ?? rect.width;

  return {
    height,
    width,
    x: edge.x < 0 ? end(rect, 'x') - width : rect.x,
    y: edge.y < 0 ? end(rect, 'y') - height : rect.y,
  };
}

export function snapSize(
  rect: Rect,
  edge: Edge,
  others: readonly Rect[],
  area: Area
) {
  const corner = {
    height: 0,
    width: 0,
    x: edgeAt(rect, 'x', edge.x),
    y: edgeAt(rect, 'y', edge.y),
  };

  const { guides, rect: at } = snap(corner, others, area);

  return {
    guides: guides.filter(({ axis }) => edge[axis] !== 0),
    rect: pullEdge(rect, edge, {
      height: rect.height + edge.y * (at.y - corner.y),
      width: rect.width + edge.x * (at.x - corner.x),
    }),
  };
}

const GIVE = 48;

export function resist(value: number, least: number, most: number) {
  const over = value < least ? value - least : Math.max(0, value - most);

  return value - over + (GIVE * over) / (GIVE + Math.abs(over));
}
