import type { Scene } from '../scene';

export const scene: Scene = {
  label: 'Leaves',
  load: async () => (await import('./leaves')).leaves,
  season: { from: 1101, to: 1130 },
};
