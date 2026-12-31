import type { Trimmings } from '../trimmings';

export const trimmings: Trimmings = {
  air: [
    { delay: -2, motion: 'float', rows: ['y'] },
    { motion: 'stroll', rows: ['.kk', 'rrk'] },
    { delay: -5, motion: 'float', rows: ['g'] },
  ],
  edge: {
    rise: 3,
    rows: [
      '.g.g........g.g.',
      '..g....g.g...g..',
      'gggggggggggggggg',
      '.g..g....g...g..',
    ],
  },
  emblem: [
    '.g...g.',
    'ggg.ggg',
    '.ggggg.',
    '...g...',
    '...g...',
    '..nnn..',
    '.nnnnn.',
  ],
  fill: 'gyn',
  ground: {
    motion: 'sway',
    origin: 'bottom',
    rows: [
      '..p.p..',
      '..ppp..',
      '..ppp..',
      '...g...',
      '.g.g.g.',
      '..ggg..',
      'aaaaaaa',
      '.aaaaa.',
      '.aaaaa.',
      '..aaa..',
    ],
  },
  hat: {
    motion: 'sway',
    origin: 'bottom',
    react: 'grow',
    rows: [
      '.gg.......',
      'gggg...gg.',
      '.gggg.gggg',
      '...gg.ggg.',
      '....ggg...',
      '....gg....',
    ],
  },
  view: {
    rows: [
      '...............www....',
      '..............wwwww...',
      '......................',
      '..g.g......g.g........',
      '...g...g.g..g....g.g..',
      '...g....g...g.....g...',
      'gggggggggggggggggggggg',
      'gngngngngngngngngngngn',
      'nnnnnnnnnnnnnnnnnnnnnn',
    ],
    sky: 'v',
  },
};
