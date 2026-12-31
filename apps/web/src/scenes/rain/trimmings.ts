import type { Trimmings } from '../trimmings';

export const trimmings: Trimmings = {
  air: [
    { motion: 'drip', rows: ['s', 's'] },
    { delay: -0.8, motion: 'drip', rows: ['s', 's'] },
    { delay: -1.5, motion: 'drip', rows: ['s', 's'] },
  ],
  edge: {
    rise: 1,
    rows: ['ssss.sssssss.sss', '.s.....ss.....s.', '........s.......'],
  },
  emblem: [
    '...s...',
    '...s...',
    '..sss..',
    '.siiss.',
    '.sisss.',
    '.sssss.',
    '..sss..',
  ],
  fill: 'sib',
  ground: {
    motion: 'bob',
    rows: [
      '...yyy...',
      '..yykyy..',
      'aayyyyy..',
      '...yyy..y',
      '.yyyyyyyy',
      '.yyayyyyy',
      '..yyyyyy.',
      'sssssssss',
    ],
  },
  hat: {
    motion: 'sway',
    origin: 'bottom',
    rows: [
      '.....k.....',
      '...yyyyy...',
      '.yyywwwyyy.',
      'yyyywwwyyyy',
      'y.yy.w.yy.y',
      '.....k.....',
      '.....k.....',
    ],
  },
  view: {
    rows: [
      '..mmmmm........mmmm...',
      '.mmmmmmmmm...mmmmmmmm.',
      '..mmmmmmm.....mmmmmm..',
      '..s...s.........s.....',
      '......s...s.....s...s.',
      '..........s..s......s.',
      '...s.........s....s...',
      '...s..............s...',
      'gggggggggggggggggggggg',
      'gggssssssgggggggsssggg',
    ],
    sky: 'v',
  },
};
