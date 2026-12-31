import type { Scene } from '../scene';
import { outfit } from './outfit';
import { trimmings } from './trimmings';

export const scene: Scene = {
  label: 'Frost',
  load: async () => (await import('./frost')).frost,
  outfit,
  season: { from: 201, to: 229 },
  trimmings,
};
