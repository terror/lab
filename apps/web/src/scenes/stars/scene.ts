import type { Scene } from '../scene';

export const scene: Scene = {
  label: 'Stars',
  load: async () => (await import('./stars')).stars,
  season: { from: 801, to: 831 },
};
