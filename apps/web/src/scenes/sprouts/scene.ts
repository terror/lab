import type { Scene } from '../scene';

export const scene: Scene = {
  label: 'Sprouts',
  load: async () => (await import('./sprouts')).sprouts,
  outfit: {
    name: 'sprouts',
    pieces: [
      {
        motion: 'sway',
        origin: 'bottom',
        part: 'coral',
        react: 'grow',
        rows: [
          '.gg.......',
          'gggg...gg.',
          '.gggg.gggg',
          '...gg.ggg.',
          '....ggg...',
          '....gg....',
          '....gg....',
        ],
        x: 6,
        y: -12,
      },
      {
        motion: 'stroll',
        part: 'coral',
        react: 'lift',
        rows: ['rk'],
        x: 8,
        y: -12,
      },
    ],
  },
  season: { from: 301, to: 331 },
};
