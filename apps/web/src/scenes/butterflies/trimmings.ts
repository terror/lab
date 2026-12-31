import type { Trimmings } from '../trimmings';

export const trimmings: Trimmings = {
  air: [
    { motion: 'flap', rows: ['aa.aa', 'aakaa', '.aka.', 'aa.aa'] },
    { delay: -1.2, motion: 'flap', rows: ['p.p', 'pkp', 'p.p'] },
    { delay: -3, motion: 'float', rows: ['c'] },
  ],
  edge: {
    rise: 3,
    rows: [
      '.c.....y.....p....',
      'cyc...ywy...pyp...',
      'gcgggggygggggpgggg',
      '..g..g...g.....g..',
    ],
  },
  emblem: [
    'aaa.aaa',
    'ayakaya',
    'aaakaaa',
    '.aakaa.',
    'aaakaaa',
    'aya.aya',
    '.a...a.',
  ],
  fill: 'cpy',
  ground: {
    motion: 'sway',
    origin: 'bottom',
    rows: [
      'c.c......',
      'ccc..y.y.',
      'ccc..yyy.',
      '.g...yyy.',
      '.g.g..g..',
      '.ggg.gg..',
      '..gg.g...',
      '.wwwwww..',
      '.wbwwbw..',
      '.wwwwww..',
    ],
  },
  hat: { rows: ['.c..y..p.', 'cycywypyp', '.gcgygpg.'] },
  view: {
    rows: [
      '..................yy..',
      '..................yy..',
      '......................',
      '.....gggg.............',
      '....ggggggg...........',
      '...gcggggcgg..........',
      '...gggcggggg...c...p..',
      '......nn......cyc.pyp.',
      '......nn...y...c...p..',
      'gggggggggggggggggggggg',
      'gggggggggggggggggggggg',
    ],
    sky: 'v',
  },
};
