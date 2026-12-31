import type { Scene } from '../scene';
import { outfit } from './outfit';
import { trimmings } from './trimmings';

export const scene: Scene = {
  label: 'Sprouts',
  load: async () => (await import('./sprouts')).sprouts,
  outfit,
  season: { from: 301, to: 331 },
  trimmings,
};
