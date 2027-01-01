import type { Scene } from '../scene';

export const scene: Scene = {
  label: 'Frost',
  load: async () => (await import('./frost')).frost,
  outfit: {
    name: 'frost',
    pieces: [
      {
        part: 'coral',
        rows: [
          '..bbbbbb..',
          '.b......b.',
          'ii......ii',
          'ii......ii',
          'ii......ii',
        ],
        x: 6,
        y: -4,
      },
      { part: 'coral', rows: ['i....i', 'i....i', 'i.....'], x: 10, y: 6 },
      {
        motion: 'fall',
        part: 'coral',
        react: 'show',
        rows: ['i.i', '.i.', 'i.i'],
        x: -2,
        y: -8,
      },
      {
        delay: -3,
        motion: 'fall',
        part: 'coral',
        react: 'show',
        rows: ['i.i', '.i.', 'i.i'],
        x: 28,
        y: -10,
      },
    ],
  },
  season: { from: 201, to: 229 },
};
