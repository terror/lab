import { MIN_HEIGHT } from '@/components/artifacts/sandbox-frame';
import { type HomeApp, homeKey } from '@/lib/data/home-apps';
import { PHONE_WIDTH, SMALL_WIDTH, homeSizes } from '@lab/protocol/home';

import {
  type Area,
  CENTER,
  GAP,
  HALF,
  type Rect,
  type Size,
  type Tile,
} from './home-layout';

const ROOM = 360;

export type Heights = Readonly<Record<string, number>>;

export function fitKey(app: HomeApp) {
  return `home:${homeKey(app)}`;
}

function scaleOf({ phone, right }: Area) {
  return phone ? right / PHONE_WIDTH : 1;
}

function spotOf({ spots }: HomeApp, area: Area): Rect | null {
  const spot = area.phone ? spots.phone : spots.wide;
  const scale = scaleOf(area);

  return spot && { ...spot, width: spot.width * scale, x: spot.x * scale };
}

function startingWidth({ size, spots }: HomeApp, { phone, right }: Area) {
  if (!phone) {
    return size?.width ?? HALF;
  }

  const width = spots.wide?.width ?? size?.width ?? CENTER;

  return width < SMALL_WIDTH ? (right - GAP) / 2 : right;
}

export function roomOf(app: HomeApp, area: Area) {
  return spotOf(app, area)?.height ?? app.size?.height ?? ROOM;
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
  const { large, medium, small, tall, wide } = homeSizes;

  if (!phone) {
    return [
      { ...small, name: 'Small' },
      { ...medium, name: 'Medium' },
      { ...wide, name: 'Wide' },
      { ...tall, name: 'Tall' },
      { ...large, name: 'Large' },
    ];
  }

  const half = (right - GAP) / 2;

  return [
    { ...small, name: 'Small', width: half },
    { ...medium, name: 'Medium', width: right },
    { ...tall, name: 'Tall', width: half },
    { ...large, name: 'Large', width: right },
  ];
}
