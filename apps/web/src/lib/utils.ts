import { createCn } from 'cn/config';

declare module 'react' {
  interface CSSProperties {
    [property: `--${string}`]: string | number | undefined;
  }
}

export const cn = createCn({
  extend: {
    classGroups: {
      duration: [{ duration: ['base', 'fast', 'slow', 'story'] }],
    },
    theme: {
      radius: ['card', 'control', 'dialog', 'menu'],
    },
  },
});

export function keysOf<T extends object>(record: T) {
  return Object.keys(record) as (keyof T & string)[];
}
