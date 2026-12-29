import { MIN_HEIGHT } from '@/components/artifacts/sandbox-frame';
import { type HomeApp, homeKey } from '@/lib/data/home-apps';

import {
  type Area,
  CENTER,
  GAP,
  HALF,
  type Rect,
  type Size,
  type Tile,
} from './home-layout';

const PHONE = 360;

const ROOM = 360;

const SMALL = 300;

export type Heights = Readonly<Record<string, number>>;

export function fitKey(app: HomeApp) {
  return `home:${homeKey(app)}`;
}

function scaleOf({ phone, right }: Area) {
  return phone ? right / PHONE : 1;
}

function spotOf({ spots }: HomeApp, area: Area): Rect | null {
  const spot = area.phone ? spots.phone : spots.wide;
  const scale = scaleOf(area);

  return spot && { ...spot, width: spot.width * scale, x: spot.x * scale };
}

function startingWidth({ spots }: HomeApp, { phone, right }: Area) {
  if (!phone) {
    return HALF;
  }

  return (spots.wide?.width ?? CENTER) < SMALL ? (right - GAP) / 2 : right;
}

export function roomOf(app: HomeApp, area: Area) {
  return spotOf(app, area)?.height ?? ROOM;
}

export function contentHeight(app: HomeApp, heights: Heights) {
  const height = heights[fitKey(app)] ?? 0;

  return height > MIN_HEIGHT ? height : Infinity;
}

export function hugged(app: HomeApp, heights: Heights, room: number) {
  return Math.min(contentHeight(app, heights), room);
}

export function isStretchy(app: HomeApp, heights: Heights, room: number) {
  const height = contentHeight(app, heights);

  return height === Infinity || Math.abs(height - room) < 2;
}

function tileOf(app: HomeApp, area: Area, heights: Heights): Tile {
  const rect = spotOf(app, area);

  return {
    key: homeKey(app),
    rect,
    size: {
      height: hugged(app, heights, roomOf(app, area)),
      width: rect?.width ?? startingWidth(app, area),
    },
  };
}

function rowOf({ spots }: HomeApp) {
  return spots.wide?.y ?? Infinity;
}

export function tilesOf(
  apps: readonly HomeApp[],
  area: Area,
  heights: Heights
): Tile[] {
  const ordered = area.phone
    ? apps.toSorted((a, b) => (rowOf(a) === rowOf(b) ? 0 : rowOf(a) - rowOf(b)))
    : apps;

  return ordered.map((app) => tileOf(app, area, heights));
}

export function spotFor(rect: Rect, height: number, area: Area): Rect {
  const scale = scaleOf(area);

  return { height, width: rect.width / scale, x: rect.x / scale, y: rect.y };
}

export type NamedSize = Size & { name: string };

export function sizesFor({ phone, right }: Area): NamedSize[] {
  const [half, full] = phone ? [(right - GAP) / 2, right] : [HALF, CENTER];

  return [
    { height: 232, name: 'Small', width: phone ? half : 232 },
    { height: 360, name: 'Medium', width: phone ? full : half },
    ...(phone ? [] : [{ height: 360, name: 'Wide', width: full }]),
    { height: 736, name: 'Tall', width: half },
    { height: 736, name: 'Large', width: full },
  ];
}
