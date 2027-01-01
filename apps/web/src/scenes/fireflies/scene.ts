import type { Scene } from '../scene';

export const scene: Scene = {
  label: 'Fireflies',
  load: async () => (await import('./fireflies')).fireflies,
  outfit: {
    name: 'fireflies',
    pieces: [
      {
        part: 'coral',
        rows: ['..kkkk..', '.k....k.', '.k....k.', 'kkkkkkkk', 'kwwkkkkk'],
        x: 8,
        y: -8,
      },
      { motion: 'blink', part: 'coral', rows: ['y'], x: 15, y: 9 },
      { delay: 1.1, motion: 'blink', part: 'blue', rows: ['y'], x: 8, y: 22 },
      { delay: 2, motion: 'blink', part: 'blue', rows: ['y'], x: 12, y: 19 },
      {
        delay: 0.6,
        motion: 'blink',
        part: 'yellow',
        rows: ['w'],
        x: 21,
        y: 23,
      },
      {
        delay: 1.6,
        motion: 'blink',
        part: 'coral',
        rows: ['.y.', 'yyy', '.y.'],
        x: 27,
        y: 1,
      },
      {
        motion: 'blink',
        part: 'coral',
        react: 'show',
        rows: ['.y.', 'yyy', '.y.'],
        x: -4,
        y: 6,
      },
      {
        delay: -1.4,
        motion: 'blink',
        part: 'coral',
        react: 'show',
        rows: ['y'],
        x: 4,
        y: -6,
      },
      {
        delay: -0.7,
        motion: 'blink',
        part: 'coral',
        react: 'show',
        rows: ['y'],
        x: 26,
        y: -10,
      },
    ],
  },
  season: { from: 701, to: 731 },
};
