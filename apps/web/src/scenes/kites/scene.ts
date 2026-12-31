import type { Scene } from '../scene';
import { outfit } from './outfit';
import { trimmings } from './trimmings';

export const scene: Scene = {
  label: 'Kites',
  load: async () => (await import('./kites')).kites,
  outfit,
  season: { from: 901, to: 930 },
  trimmings,
};
