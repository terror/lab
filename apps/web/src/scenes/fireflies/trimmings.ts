import type { Trimmings } from '../trimmings';

export const trimmings: Trimmings = {
  air: [
    { motion: 'blink', rows: ['.y.', 'yyy', '.y.'] },
    { delay: -1.4, motion: 'blink', rows: ['y'] },
    { delay: -0.7, motion: 'blink', rows: ['y'] },
  ],
  edge: {
    rise: 1,
    rows: ['kkkkkkkkkkkk', '..k.....k...', '..y.....c...', '..y.....c...'],
  },
  emblem: [
    '..k.k..',
    '...k...',
    'iirrrii',
    'iikkkii',
    '.iyyyi.',
    '..yyy..',
    '...y...',
  ],
  fill: 'ygb',
  ground: {
    rows: [
      '..kkkk..',
      '.k....k.',
      '.kkkkkk.',
      'kkkkkkkk',
      'kiiiiiik',
      'kiiyyiik',
      'kiyyyyik',
      'kiyyyyik',
      'kkkkkkkk',
    ],
  },
  hat: {
    react: 'lift',
    rows: ['...gggggg...', '..gggggggg..', '..nnnyynnn..', 'gggggggggggg'],
  },
  view: {
    rows: [
      '....w............ww...',
      '............w...ww....',
      '................ww....',
      '......y..........ww...',
      '.w..............y.....',
      '....g.......y......g..',
      '...ggg....g.......ggg.',
      '..ggggg..ggg..y..ggggg',
      '...ggg..ggggg.....ggg.',
      'gggggggggggggggggggggg',
      'gggggygggggggggggyyggg',
    ],
    sky: 'b',
  },
};
