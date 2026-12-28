import type { Scene } from '../scene';
import { outfit } from './outfit';

export const scene: Scene = {
  label: 'Rain',
  load: async () => (await import('./rain')).rain,
  outfit,
  season: { from: 401, to: 430 },
};
