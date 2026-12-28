import type { Scene } from '../scene';

export const scene: Scene = {
  label: 'Frost',
  load: async () => (await import('./frost')).frost,
  season: { from: 201, to: 229 },
};
