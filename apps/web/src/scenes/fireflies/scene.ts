import type { Scene } from '../scene';

export const scene: Scene = {
  label: 'Fireflies',
  load: async () => (await import('./fireflies')).fireflies,
  season: { from: 701, to: 731 },
};
