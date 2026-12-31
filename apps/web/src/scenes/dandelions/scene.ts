import type { Scene } from '../scene';
import { outfit } from './outfit';
import { trimmings } from './trimmings';

export const scene: Scene = {
  label: 'Dandelions',
  load: async () => (await import('./dandelions')).dandelions,
  outfit,
  season: { from: 601, to: 630 },
  trimmings,
};
