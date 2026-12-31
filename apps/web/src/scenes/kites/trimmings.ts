import type { Trimmings } from '../trimmings';

export const trimmings: Trimmings = {
  air: [
    { delay: -1, motion: 'bob', rows: ['.r.', 'rys', '.s.', '..k', '.k.'] },
    { delay: -3, motion: 'float', rows: ['ww'] },
    { delay: -5, motion: 'float', rows: ['a'] },
  ],
  edge: {
    rise: 1,
    rows: ['kkkkkkkkkkkkkkkk', 'rrr.yyy.sss.ggg.', '.r...y...s...g..'],
  },
  emblem: [
    '...r...',
    '..rry..',
    '.rrryy.',
    '.sssgg.',
    '..ssg..',
    '...s...',
    '..k....',
  ],
  fill: 'rys',
  ground: {
    motion: 'sway',
    origin: 'bottom',
    rows: [
      '.rrr....',
      '.rrr.yyy',
      '..rryyyy',
      '...kkyy.',
      '.sskk...',
      'ssssgg..',
      'sss.ggg.',
      '...nggg.',
      '...n....',
      '...n....',
      '...n....',
    ],
  },
  hat: {
    react: 'lift',
    rows: [
      'rrrr..yyyy',
      '....kk....',
      '..rryyss..',
      '.rrryysss.',
      '.rrryysss.',
      'bbbbbbbbbbbb',
    ],
  },
  view: {
    rows: [
      '..........r...........',
      '.........rry......www.',
      '.www.....ssg.....wwwww',
      'wwwww.....s...........',
      '...........k..........',
      '..........k...........',
      '...........k..........',
      '............k.........',
      'gggg.........k....gggg',
      'ggggggggg.....k.gggggg',
      'gggggggggggggggggggggg',
    ],
    sky: 'v',
  },
};
