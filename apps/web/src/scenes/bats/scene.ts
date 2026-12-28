import type { Scene } from '../scene';

export const scene: Scene = {
  label: 'Bats',
  load: async () => (await import('./bats')).bats,
  season: { from: 1001, to: 1031 },
};
