import type { Trimmings } from '../trimmings';

export const trimmings: Trimmings = {
  air: [
    { motion: 'blink', rows: ['.y.', 'yyy', '.y.'] },
    { delay: -1, motion: 'blink', rows: ['w'] },
    { delay: -2, motion: 'blink', rows: ['y'] },
  ],
  edge: {
    rise: 1,
    rows: [
      'pppppppppppppp',
      '..p......p....',
      '..y......p....',
      '.yyy.....w....',
      '..y...........',
    ],
  },
  emblem: [
    '...y...',
    '...y...',
    '.yyyyy.',
    'yyywyyy',
    '.yyyyy.',
    '..y.y..',
    '.y...y.',
  ],
  fill: 'pyb',
  ground: {
    react: 'lift',
    rows: [
      '...r...',
      '..rrr..',
      '..www..',
      '.wwwww.',
      '.wsssw.',
      '.wsssw.',
      '.wwwww.',
      'rrwwwrr',
      'rrwwwrr',
      '..aya..',
    ],
  },
  hat: {
    motion: 'bob',
    rows: [
      '....pppp..yy',
      '...ppppppyy.',
      '...ppppyyp..',
      '..pyyyypppp.',
      '.yyypppppp..',
      'yy..pppp....',
    ],
  },
  view: {
    rows: [
      '....w..........w......',
      '..............w.w.....',
      '.y..........w..w...y..',
      '.......w..............',
      '...w..........w....w..',
      '..........y...........',
      '..w....w..........w...',
      '.............kk.......',
      '.....kk....kkkkkk.....',
      '..kkkkkkkkkkkkkkkkkk..',
      'kkkkkkkkkkkkkkkkkkkkkk',
    ],
    sky: 'b',
  },
};
