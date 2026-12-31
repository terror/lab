import type { Trimmings } from '../trimmings';

export const trimmings: Trimmings = {
  air: [
    { motion: 'fall', rows: ['a.', 'aa'] },
    { delay: -2, motion: 'fall', rows: ['cc', '.c'] },
    { delay: -4, motion: 'fall', rows: ['yy', 'y.'] },
  ],
  edge: {
    rise: 3,
    rows: [
      '...a.......c....',
      '..aac...y.ccc...',
      'aaaccyayyycccaay',
      '.a...y....c...a.',
    ],
  },
  emblem: [
    '...r...',
    '.r.r.r.',
    'rrrrrrr',
    '.rraarr',
    '..rar..',
    '.rrarr.',
    '...a...',
  ],
  fill: 'arn',
  ground: {
    rows: [
      '....a......',
      '...aa.n....',
      '..nnnnnn...',
      '.nnnnnnnn..',
      'nnnnnnnnaa.',
      'nnnnnnnakaa',
      'nnnnnnaaaak',
      '.aa..aa....',
    ],
  },
  hat: {
    react: 'lift',
    rows: [
      '......nn..',
      '.....nn...',
      '..nnnnnn..',
      '.nannannn.',
      'nnnannannn',
      'nnnnnnnnnn',
    ],
  },
  view: {
    rows: [
      '.....aaa..............',
      '...aayyaac............',
      '..ayaaaccca.......cc..',
      '..aaaccaaya......cccc.',
      '..accaaayaa.....ccaccc',
      '...aayyaaa......cccacc',
      '......nn.........ccc..',
      '......nn..........n...',
      '.a....nn...c......n...',
      'aayaccaayaccaaayccaaya',
      'ccaayaaccaaayaaccaaayc',
    ],
    sky: 'v',
  },
};
