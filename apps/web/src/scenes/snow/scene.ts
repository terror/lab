import type { Scene } from '../scene';

export const scene: Scene = {
  label: 'Snow',
  load: async () => (await import('./snow')).snow,
  outfit: {
    name: 'snow',
    pieces: [
      {
        part: 'coral',
        react: 'lift',
        rows: [
          '....ww....',
          '...wwww...',
          '..ssssss..',
          '.wswswsws.',
          '.ssssssss.',
          '.wwwwwwww.',
        ],
        x: 6,
        y: -10,
      },
      { part: 'coral', rows: ['rrwrrw', 'wrrwrr'], x: 10, y: 7 },
      {
        motion: 'sway',
        origin: 'top',
        part: 'coral',
        rows: ['rr', 'ww', 'rr', 'ww'],
        x: 18,
        y: 11,
      },
    ],
  },
  season: { from: 1201, to: 131 },
};
