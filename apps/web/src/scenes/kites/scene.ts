import type { Scene } from '../scene';

export const scene: Scene = {
  label: 'Kites',
  load: async () => (await import('./kites')).kites,
  outfit: {
    name: 'kites',
    pieces: [
      {
        part: 'coral',
        rows: ['k', 'k', 'k', 'k', 'k', 'k', 'k'],
        x: 15,
        y: -12,
      },
      {
        motion: 'spin',
        part: 'coral',
        rows: [
          '.rrr....',
          '.rrr..yy',
          '..rr.yyy',
          '...ryyyy',
          'ssssw...',
          'sss.ww..',
          'ss..www.',
          '....www.',
        ],
        x: 8,
        y: -20,
      },
    ],
  },
  season: { from: 901, to: 930 },
};
