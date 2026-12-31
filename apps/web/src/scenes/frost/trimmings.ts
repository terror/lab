import type { Trimmings } from '../trimmings';

export const trimmings: Trimmings = {
  air: [
    { motion: 'fall', rows: ['i.i', '.i.', 'i.i'] },
    { delay: -3, motion: 'blink', rows: ['.i.', 'iii', '.i.'] },
    { delay: -1.5, motion: 'blink', rows: ['i'] },
  ],
  edge: {
    rise: 1,
    rows: ['iiiiiiiiiiii', 'i.ii.iii.ii.', 'i..i..i..i..', '...i..i.....'],
  },
  emblem: [
    '.rr.rr.',
    'rwrrrrr',
    'rwrrrrr',
    'rrrrrrr',
    '.rrrrr.',
    '..rrr..',
    '...r...',
  ],
  fill: 'ibr',
  ground: {
    rows: [
      '..kkkk..',
      '.kkkkkk.',
      '.kwkkwk.',
      '.kwyywk.',
      'kkwwwwkk',
      'kwwwwwwk',
      'kwwwwwwk',
      '.wwwwww.',
      '.yy..yy.',
    ],
  },
  hat: {
    react: 'lift',
    rows: [
      '....ii....',
      '...iiii...',
      '..bbbbbb..',
      '.bbibbibb.',
      '.bibbibbb.',
      '.iiiiiiii.',
    ],
  },
  view: {
    rows: [
      '...n....n.............',
      '....n..n..........w...',
      '.n...nn..n.......www..',
      '..nnnnnnn.......wwwww.',
      '....nn.........wwwwwww',
      'wwwwnnwwwwwwwwwwwwwwww',
      'wwiiiiiiiiiiiiiiiwwwww',
      'wiiiwiiiiiiiwiiiiiiwww',
      'wwwiiiiiiiiiiiiiiwwwww',
    ],
    sky: 'v',
  },
};
