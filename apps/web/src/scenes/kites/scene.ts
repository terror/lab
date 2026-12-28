import type { Scene } from '../scene';

export const scene: Scene = {
  label: 'Kites',
  load: async () => (await import('./kites')).kites,
  season: { from: 901, to: 930 },
};
