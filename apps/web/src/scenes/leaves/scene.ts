import type { Scene } from '../scene';
import { outfit } from './outfit';
import { trimmings } from './trimmings';

export const scene: Scene = {
  label: 'Leaves',
  load: async () => (await import('./leaves')).leaves,
  outfit,
  season: { from: 1101, to: 1130 },
  trimmings,
};
