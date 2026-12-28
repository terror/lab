import type { Scene } from '../scene';

export const scene: Scene = {
  label: 'Snow',
  load: async () => (await import('./snow')).snow,
  season: { from: 1201, to: 131 },
};
