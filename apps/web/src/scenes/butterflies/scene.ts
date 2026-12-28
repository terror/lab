import type { Scene } from '../scene';
import { outfit } from './outfit';

export const scene: Scene = {
  label: 'Butterflies',
  load: async () => (await import('./butterflies')).butterflies,
  outfit,
  season: { from: 501, to: 531 },
};
