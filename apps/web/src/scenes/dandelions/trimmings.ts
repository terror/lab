import type { Trimmings } from '../trimmings';

export const trimmings: Trimmings = {
  air: [
    { motion: 'float', rows: ['w.w', '.w.', '.n.'] },
    { delay: -2.5, motion: 'float', rows: ['w.w', '.w.', '.n.'] },
    { delay: -5, motion: 'float', rows: ['w'] },
  ],
  edge: {
    rise: 3,
    rows: [
      '..y......w.......',
      '.yyy....www...y..',
      'gggggggggggggggggg',
      '.g....g....g...g..',
    ],
  },
  emblem: [
    '..yyy..',
    '.yyyyy.',
    'yyyayyy',
    'yyaaayy',
    'yyyayyy',
    '.yyyyy.',
    '..yyy..',
  ],
  fill: 'ywg',
  ground: {
    motion: 'sway',
    origin: 'bottom',
    rows: [
      '..www....',
      '.wwwww...',
      '.wwnww.y.',
      '.wwwwwyyy',
      '..www..y.',
      '...g...g.',
      '...g...g.',
      '.g.g.g.g.',
      '..ggggg..',
    ],
  },
  hat: {
    react: 'lift',
    rows: ['...yyyyyy...', '..yyyyyyyy..', '..rrrrrrrr..', 'yyyyyyyyyyyy'],
  },
  view: {
    rows: [
      '...yyy................',
      '...yyy........www.....',
      '...yyy.......wwwww....',
      '......................',
      '.....w..........w.....',
      '....www....y...www....',
      '.....w....yyy...w...y.',
      '.....g.....g....g..yyy',
      'gggggggggggggggggggggg',
      'gggyggggggggyggggggggg',
      'gggggggygggggggggygggg',
    ],
    sky: 'v',
  },
};
