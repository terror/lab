import type { Scene } from '../scene';

export const scene: Scene = {
  label: 'Stars',
  load: async () => (await import('./stars')).stars,
  outfit: {
    name: 'stars',
    pieces: [
      {
        motion: 'bob',
        part: 'coral',
        rows: [
          '....pppp..yy',
          '...ppppppyy.',
          '...ppppyyp..',
          '..pyyyypppp.',
          '.yyypppppp..',
          'yy..pppp....',
        ],
        x: 4,
        y: -16,
      },
      {
        motion: 'blink',
        part: 'coral',
        rows: ['.y.', 'yyy', '.y.'],
        x: -8,
        y: 2,
      },
      { delay: 1.3, motion: 'blink', part: 'coral', rows: ['w'], x: 30, y: 2 },
      {
        delay: -1,
        motion: 'blink',
        part: 'coral',
        react: 'show',
        rows: ['.y.', 'yyy', '.y.'],
        x: 32,
        y: -12,
      },
      {
        delay: -2,
        motion: 'blink',
        part: 'coral',
        react: 'show',
        rows: ['w'],
        x: 2,
        y: -20,
      },
    ],
  },
  season: { from: 801, to: 831 },
};
