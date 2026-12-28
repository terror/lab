import type { Look } from '@/components/ui/outfit';

export const outfit: Look = {
  name: 'kites',
  pieces: [
    { part: 'coral', rows: ['k', 'k', 'k', 'k', 'k', 'k', 'k'], x: 15, y: -12 },
    {
      motion: 'spin',
      part: 'coral',
      rows: [
        '.rrr....',
        '.rrr..yy',
        '..rr.yyy',
        '...ryyyy',
        'ssssw...',
        'sss.ww..',
        'ss..www.',
        '....www.',
      ],
      x: 8,
      y: -20,
    },
  ],
};
