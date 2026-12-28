import type { Scene } from '../scene';
import { outfit } from './outfit';

export const scene: Scene = {
  label: 'Fireflies',
  load: async () => (await import('./fireflies')).fireflies,
  outfit,
  season: { from: 701, to: 731 },
};
