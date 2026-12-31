import type { Scene } from '../scene';

export const scene: Scene = {
  label: 'Bats',
  load: async () => (await import('./bats')).bats,
  outfit: {
    name: 'bats',
    pieces: [
      { part: 'coral', rows: ['p....p', 'pp..pp', 'pp..pp'], x: 10, y: -4 },
      {
        motion: 'flap',
        origin: 'right',
        part: 'coral',
        rows: [
          'p........',
          'ppp....p.',
          'ppppp.ppp',
          '.pppppppp',
          '.pp.pp.pp',
          '.p...p..p',
        ],
        x: -6,
        y: 5,
      },
      {
        motion: 'flap',
        origin: 'left',
        part: 'coral',
        rows: [
          '........p',
          '.p....ppp',
          'ppp.ppppp',
          'pppppppp.',
          'pp.pp.pp.',
          'p..p...p.',
        ],
        x: 20,
        y: 5,
      },
      { part: 'coral', rows: ['k..k'], x: 12, y: 3 },
      { part: 'coral', rows: ['w..w'], x: 12, y: 6 },
    ],
  },
  season: { from: 1001, to: 1031 },
};
