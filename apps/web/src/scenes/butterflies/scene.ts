import type { Scene } from '../scene';

export const scene: Scene = {
  label: 'Butterflies',
  load: async () => (await import('./butterflies')).butterflies,
  outfit: {
    name: 'butterflies',
    pieces: [
      {
        part: 'coral',
        rows: ['.w..s..w.', 'wywsyswyw', '.wggsggw.'],
        x: 7,
        y: -4,
      },
      {
        motion: 'flap',
        part: 'coral',
        react: 'lift',
        rows: ['aa...aa', 'aaa.aaa', '.aa.aa.', 'aaa.aaa'],
        x: 9,
        y: -14,
      },
      { part: 'coral', react: 'lift', rows: ['k', 'k', 'k'], x: 15, y: -12 },
    ],
  },
  season: { from: 501, to: 531 },
};
