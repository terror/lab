import type { Scene } from '../scene';
import { outfit } from './outfit';
import { trimmings } from './trimmings';

export const scene: Scene = {
  label: 'Stars',
  load: async () => (await import('./stars')).stars,
  outfit,
  season: { from: 801, to: 831 },
  trimmings,
};
