import { MIN_HEIGHT } from '@/components/artifacts/sandbox-frame';
import { type HomeApp, homeKey } from '@/lib/data/home-apps';

import { GAP, type Place, STARTING, STEP, type Tile } from './home-grid';

export type Heights = Readonly<Record<string, number>>;

export function fitKey(app: HomeApp) {
  return `home:${homeKey(app)}`;
}

export function roomFor(height: number) {
  return height * STEP - GAP;
}

export function roomOf(app: HomeApp) {
  return roomFor((app.place ?? STARTING).height);
}

export function fittedHeight(app: HomeApp, heights: Heights) {
  const room = roomOf(app);
  const height = heights[fitKey(app)] ?? 0;

  return height > MIN_HEIGHT ? Math.min(height, room) : room;
}

export function fittedTile(app: HomeApp, heights: Heights): Tile {
  const size = {
    height: Math.ceil((fittedHeight(app, heights) + GAP) / STEP),
    width: (app.place ?? STARTING).width,
  };

  return {
    key: homeKey(app),
    place: app.place && { ...app.place, ...size },
    size,
  };
}

export function keptPlace(app: HomeApp, place: Place): Place {
  return { ...place, height: (app.place ?? STARTING).height };
}
