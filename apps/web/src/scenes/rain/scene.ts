import type { Scene } from '../scene';

export const scene: Scene = {
  label: 'Rain',
  load: async () => (await import('./rain')).rain,
  season: { from: 401, to: 430 },
};
