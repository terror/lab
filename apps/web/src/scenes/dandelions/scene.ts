import type { Scene } from '../scene';

export const scene: Scene = {
  label: 'Dandelions',
  load: async () => (await import('./dandelions')).dandelions,
  season: { from: 601, to: 630 },
};
