import type { Trimmings } from '../trimmings';

export const trimmings: Trimmings = {
  air: [
    { motion: 'flap', rows: ['p..p..p', 'ppppppp', '.p.p.p.'] },
    { delay: -1.2, motion: 'flap', rows: ['p...p', 'ppppp', '.p.p.'] },
    { delay: -0.6, motion: 'blink', rows: ['y.y'] },
  ],
  edge: {
    rise: 1,
    rows: [
      'mmmmmmmmmmmmmmmm',
      'm.m..m...m..m.m.',
      '.m..m..m..m..m..',
      '.k.m.......m....',
      'kkk.............',
      'k.k.............',
    ],
  },
  emblem: [
    '.p...p.',
    '.ppppp.',
    '.pypyp.',
    'ppppppp',
    'ppppppp',
    'p.ppp.p',
    '...p...',
  ],
  fill: 'ayp',
  ground: {
    rows: [
      '....gg...',
      '...g.....',
      '.aaaaaaa.',
      'acaaacaaa',
      'aakkakkaa',
      'aakkakkaa',
      'acaaaaaaa',
      'akakakaka',
      'aakakakaa',
      '.aaaaaaa.',
    ],
  },
  hat: {
    react: 'lift',
    rows: [
      '......kkk...',
      '.....kkk....',
      '....kkkk....',
      '...kkkkkk...',
      '...yyyyyy...',
      '..kkkkkkkk..',
      'kkkkkkkkkkkk',
    ],
  },
  view: {
    rows: [
      '..............yyy.....',
      '.............yyyyy....',
      '.k..k..k.....yyyyy....',
      '.kkkkkkk.....yyyyy....',
      '..k.k.k.......yyy.....',
      '......................',
      '....k.................',
      '...kkk......k.........',
      '..kykyk....kkk..k..k..',
      '..kkkkk....kyk..kkkk..',
      'kkkkkkkkkkkkkkkkkkkkkk',
    ],
    sky: 'p',
  },
};
