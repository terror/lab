import type { Scene } from '../scene';
import { outfit } from './outfit';

export const scene: Scene = {
  label: 'Bats',
  load: async () => (await import('./bats')).bats,
  outfit,
  season: { from: 1001, to: 1031 },
};
