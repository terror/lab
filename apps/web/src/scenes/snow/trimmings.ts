import type { Trimmings } from '../trimmings';

export const trimmings: Trimmings = {
  air: [
    { motion: 'fall', rows: ['w'] },
    { delay: -2, motion: 'fall', rows: ['i.i', '.i.', 'i.i'] },
    { delay: -4, motion: 'fall', rows: ['w'] },
  ],
  edge: { rise: 2, rows: ['..www....ww...', 'wwwwwwwwwwwwww'] },
  emblem: [
    '...b...',
    '.b.b.b.',
    '..bbb..',
    'bbbbbbb',
    '..bbb..',
    '.b.b.b.',
    '...b...',
  ],
  fill: 'rwg',
  ground: {
    rows: [
      '..kkk..',
      '.kkkkk.',
      '..www..',
      '.wkwkw.',
      '..wcw..',
      '.rrrrr.',
      '.wwwrw.',
      'wwwkwww',
      'wwwwwww',
      '.wwkww.',
    ],
  },
  hat: {
    react: 'lift',
    rows: [
      '....ww....',
      '...wwww...',
      '..ssssss..',
      '.wswswsws.',
      '.ssssssss.',
      '.wwwwwwww.',
    ],
  },
  view: {
    rows: [
      '....g.................',
      '...ggg.......ww.......',
      '...ggg......wwww......',
      '..ggggg....nnnnnn..g..',
      '..ggggg....nynnyn.ggg.',
      'wwwwnwwww..nnnnnn.ggg.',
      'wwwwwwwwwwwwwwwwwwwwww',
      'wwwwwwwwwwwwwwwwwwwwww',
    ],
    sky: 'v',
  },
};
