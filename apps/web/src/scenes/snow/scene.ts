import type { Scene } from '../scene';
import { outfit } from './outfit';
import { trimmings } from './trimmings';

export const scene: Scene = {
  label: 'Snow',
  load: async () => (await import('./snow')).snow,
  outfit,
  season: { from: 1201, to: 131 },
  trimmings,
};
