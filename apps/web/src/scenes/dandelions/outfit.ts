import type { Look } from '@/components/ui/outfit';

export const outfit: Look = {
  name: 'dandelions',
  pieces: [
    {
      motion: 'sway',
      origin: 'bottom',
      part: 'coral',
      rows: ['.w.w.', 'wwwww', 'wwgww', '.wgw.', '..g..', '..g..', '..g..'],
      x: 20,
      y: -18,
    },
    {
      part: 'coral',
      rows: ['...yyyyyy...', '..yyyyyyyy..', '..rrrrrrrr..', 'yyyyyyyyyyyy'],
      x: 4,
      y: -6,
    },
    { motion: 'float', part: 'coral', rows: ['w.w', '.w.'], x: 28, y: -20 },
    {
      delay: -2,
      motion: 'float',
      part: 'coral',
      react: 'show',
      rows: ['w.w', '.w.'],
      x: 24,
      y: -16,
    },
    {
      delay: -4.5,
      motion: 'float',
      part: 'coral',
      react: 'show',
      rows: ['w.w', '.w.'],
      x: 27,
      y: -14,
    },
  ],
};
