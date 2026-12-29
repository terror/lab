import { readStored, writeStored } from '@/lib/storage';
import { z } from 'zod';

const HEIGHTS_KEY = 'app-heights';

const KEPT_HEIGHTS = 200;

const heightsSchema = z.record(z.string(), z.number());

export function keptHeights() {
  return readStored(HEIGHTS_KEY, heightsSchema, {});
}

export function keptHeight(place: string | undefined) {
  return place === undefined ? undefined : keptHeights()[place];
}

export function keepHeight(place: string, height: number) {
  const { [place]: before, ...others } = keptHeights();

  if (before === height) {
    return;
  }

  writeStored(
    HEIGHTS_KEY,
    Object.fromEntries(
      [...Object.entries(others), [place, height] as const].slice(-KEPT_HEIGHTS)
    )
  );
}
