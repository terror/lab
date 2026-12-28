import type { Look } from '@/components/ui/outfit';

export const outfit: Look = {
  name: 'sprouts',
  pieces: [
    {
      motion: 'sway',
      origin: 'bottom',
      part: 'coral',
      react: 'grow',
      rows: [
        '.gg.......',
        'gggg...gg.',
        '.gggg.gggg',
        '...gg.ggg.',
        '....ggg...',
        '....gg....',
        '....gg....',
      ],
      x: 6,
      y: -12,
    },
    {
      motion: 'stroll',
      part: 'coral',
      react: 'lift',
      rows: ['rk'],
      x: 8,
      y: -12,
    },
  ],
};
