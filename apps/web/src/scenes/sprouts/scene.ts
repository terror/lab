import type { Scene } from '../scene';

export const scene: Scene = {
  label: 'Sprouts',
  load: async () => (await import('./sprouts')).sprouts,
  season: { from: 301, to: 331 },
};
