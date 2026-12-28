import type { Look } from '@/components/ui/outfit';

export const outfit: Look = {
  name: 'leaves',
  pieces: [
    {
      motion: 'sway',
      origin: 'bottom',
      part: 'coral',
      rows: [
        '.....aaa......',
        '...aayyaac....',
        '..ayyaaaccc...',
        '.aaaaccaaaayy.',
        '.accaaaayyaaa.',
        'aaccaaaaaaaaaa',
        '.ayyaaaaaacca.',
        '..aayy.nnaaa..',
        '......nn..n...',
        '......nnnn....',
        '......nn......',
        '......nn......',
        '......nn......',
        '......nn......',
      ],
      x: 2,
      y: -26,
    },
    {
      motion: 'sway',
      origin: 'bottom',
      part: 'coral',
      rows: ['.kkkk.', 'kykkyk', '.kkkk.'],
      x: 10,
      y: -18,
    },
    { motion: 'fall', part: 'coral', rows: ['a.', 'aa'], x: 4, y: -10 },
    {
      delay: 2.4,
      motion: 'fall',
      part: 'coral',
      rows: ['cc', '.c'],
      x: 25,
      y: -8,
    },
  ],
};
