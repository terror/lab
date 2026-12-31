import type { Scene } from '../scene';

export const scene: Scene = {
  label: 'Rain',
  load: async () => (await import('./rain')).rain,
  outfit: {
    name: 'rain',
    pieces: [
      {
        motion: 'sway',
        origin: 'bottom',
        part: 'coral',
        rows: [
          '......k......',
          '....yyyyy....',
          '..yyywwwyyy..',
          '.yyyywwwyyyy.',
          'yyyyywwwyyyyy',
          'y..yy.w.yy..y',
          '......k......',
          '......k......',
          '......k......',
          '......k......',
        ],
        x: 3,
        y: -18,
      },
      {
        motion: 'drip',
        part: 'coral',
        react: 'show',
        rows: ['s', 's'],
        x: 1,
        y: -6,
      },
      {
        delay: -0.8,
        motion: 'drip',
        part: 'coral',
        react: 'show',
        rows: ['s', 's'],
        x: 29,
        y: -6,
      },
      {
        delay: -1.5,
        motion: 'drip',
        part: 'coral',
        react: 'show',
        rows: ['s', 's'],
        x: -5,
        y: -10,
      },
    ],
  },
  season: { from: 401, to: 430 },
};
