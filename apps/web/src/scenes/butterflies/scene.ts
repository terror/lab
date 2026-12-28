import type { Scene } from '../scene';

export const scene: Scene = {
  label: 'Butterflies',
  load: async () => (await import('./butterflies')).butterflies,
  season: { from: 501, to: 531 },
};
