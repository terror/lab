export const GAP = 16;

export const CENTER = 6;

export const STEP = 736 / CENTER;

export const SMALLEST = 2;

export const STARTING = { height: 3, width: 3 };

export type Place = { height: number; width: number; x: number; y: number };

export type Tile = {
  key: string;
  place: Place | null;
  size?: Pick<Place, 'height' | 'width'>;
};

export type Grid = {
  above: number;
  columns: number;
  left: number;
  stacked: boolean;
  step: number;
};

export type Places = ReadonlyMap<string, Place>;

const open: Grid = {
  above: 1000,
  columns: 2000,
  left: -1000,
  stacked: false,
  step: STEP,
};

export function gridFor(width: number, above: number): Grid {
  const count = Math.max(1, Math.floor((width + GAP) / STEP));

  if (count < CENTER) {
    return {
      above: 0,
      columns: count,
      left: 0,
      stacked: true,
      step: (width + GAP) / count,
    };
  }

  const side = Math.floor((count - CENTER) / 2);

  return {
    above: Math.max(0, Math.floor(above / STEP)),
    columns: CENTER + side * 2,
    left: 0 - side,
    stacked: false,
    step: STEP,
  };
}

function overlaps(a: Place, b: Place) {
  return (
    a.x < b.x + b.width &&
    b.x < a.x + a.width &&
    a.y < b.y + b.height &&
    b.y < a.y + a.height
  );
}

function crossesCenter({ width, x, y }: Place) {
  return y < 0 && x < CENTER && x + width > 0;
}

function drop(place: Place, taken: readonly Place[]) {
  let spot = place;

  while (crossesCenter(spot) || taken.some((other) => overlaps(spot, other))) {
    spot = { ...spot, y: spot.y + 1 };
  }

  return spot;
}

function fitted(place: Place, { above, columns, left }: Grid): Place {
  const width = Math.min(place.width, columns);

  return {
    ...place,
    width,
    x: Math.min(Math.max(place.x, left), left + columns - width),
    y: Math.max(place.y, -above),
  };
}

function firstSpot(
  { height, width: wanted }: Pick<Place, 'height' | 'width'>,
  taken: readonly Place[],
  { columns }: Grid
) {
  const across = Math.min(columns, CENTER);
  const width = Math.min(wanted, across);

  const spots = Array.from({ length: across - width + 1 }, (_, x) =>
    drop({ height, width, x, y: 0 }, taken)
  );

  return spots.reduce((best, spot) => (spot.y < best.y ? spot : best));
}

function inOrder(tiles: readonly Tile[]) {
  const at = ({ place }: Tile) => place ?? { x: 0, y: Infinity };

  return tiles.toSorted((a, b) => {
    const [first, second] = [at(a), at(b)];

    return first.y === second.y ? first.x - second.x : first.y - second.y;
  });
}

function placed(tiles: readonly Tile[], grid: Grid): Tile[] {
  const places = settle(tiles, grid);

  return tiles.map(({ key, place }) => ({
    key,
    place: place ?? places.get(key) ?? null,
  }));
}

export function settle(
  loose: readonly Tile[],
  grid: Grid,
  held?: { key: string; place: Place }
): Places {
  const places = new Map<string, Place>();
  const tiles = held ? placed(loose, grid) : loose;

  if (held) {
    places.set(held.key, drop(fitted(held.place, grid), []));
  }

  for (const { key, place, size = STARTING } of inOrder(tiles)) {
    if (!places.has(key)) {
      const taken = [...places.values()];

      places.set(
        key,
        place && !grid.stacked
          ? drop(fitted(place, grid), taken)
          : firstSpot(place ?? size, taken, grid)
      );
    }
  }

  return places;
}

function same(a: Place | null | undefined, b: Place) {
  return (
    a?.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height
  );
}

export function arrange(
  tiles: readonly Tile[],
  grid: Grid,
  held: { key: string; place: Place }
): Places {
  const wide = grid.stacked ? open : grid;
  const before = settle(tiles, wide);
  const after = settle(tiles, wide, held);

  return new Map(
    tiles.flatMap(({ key, place }) => {
      const next = after.get(key);

      return next && (!place || !same(before.get(key), next))
        ? [[key, next] as const]
        : [];
    })
  );
}

export function resize(
  tiles: readonly Tile[],
  grid: Grid,
  key: string,
  size: Pick<Place, 'height' | 'width'>
): Places {
  const place = settle(tiles, grid.stacked ? open : grid).get(key);

  return place
    ? arrange(tiles, grid, { key, place: { ...place, ...size } })
    : new Map();
}

export function swap(tiles: readonly Tile[], key: string, by: -1 | 1): Places {
  const known = placed(tiles, open);
  const order = inOrder(known);
  const index = order.findIndex((tile) => tile.key === key);
  const [tile, other] = [order[index], order[index + by]];

  if (!tile?.place || !other?.place) {
    return new Map();
  }

  const swapped = new Map([
    [tile.key, { ...tile.place, x: other.place.x, y: other.place.y }],
    [other.key, { ...other.place, x: tile.place.x, y: tile.place.y }],
  ]);

  return settle(
    known.map((one) => ({ ...one, place: swapped.get(one.key) ?? one.place })),
    open
  );
}
