import { type Direction, translation, watchSwipe } from '@/lib/feel/swipe';
import type { RefObject } from 'react';

export type Side = 'top' | 'right' | 'bottom' | 'left';

export type Parts = {
  content: RefObject<HTMLElement | null>;
  overlay: RefObject<HTMLElement | null>;
};

const exits: Record<Side, Direction> = {
  bottom: 'down',
  left: 'left',
  right: 'right',
  top: 'up',
};

export function sizeOf({ content }: Parts, side: Side) {
  const { offsetHeight = 0, offsetWidth = 0 } = content.current ?? {};

  return Math.max(
    side === 'left' || side === 'right' ? offsetWidth : offsetHeight,
    1
  );
}

export function pull({ content, overlay }: Parts, side: Side, hidden: number) {
  const { axis, percent } = translation(exits[side], hidden);

  if (content.current) {
    content.current.dataset.pulled = '';
    content.current.style.transform = `translate${axis.toUpperCase()}(${percent})`;
    content.current.style.transition = 'none';
  }

  if (overlay.current) {
    overlay.current.dataset.pulled = '';
    overlay.current.style.opacity = String(1 - hidden);
    overlay.current.style.transition = 'none';
  }
}

export function release(
  { content, overlay }: Parts,
  side: Side,
  open: boolean
) {
  content.current?.style.removeProperty('transition');
  overlay.current?.style.removeProperty('transition');

  if (open) {
    content.current?.style.removeProperty('transform');
    overlay.current?.style.removeProperty('opacity');

    return;
  }

  const { axis, percent } = translation(exits[side], 1);

  content.current?.style.setProperty(
    `--tw-exit-translate-${axis}`,
    percent,
    'important'
  );
}

const pulledStyles = [
  '--tw-exit-translate-x',
  '--tw-exit-translate-y',
  'opacity',
  'transform',
  'transition',
];

export function reset({ content, overlay }: Parts) {
  for (const { current } of [content, overlay]) {
    delete current?.dataset.pulled;

    for (const property of pulledStyles) {
      current?.style.removeProperty(property);
    }
  }
}

export function watchSwipeAway(
  parts: Parts,
  side: Side,
  onClose: () => void,
  reach?: number
) {
  const stops = [parts.content.current, parts.overlay.current]
    .filter((element) => element !== null)
    .map((element) =>
      watchSwipe(element, {
        direction: exits[side],
        onEnd: (completed) => {
          release(parts, side, !completed);

          if (completed) {
            onClose();
          }
        },
        onMove: (progress) => pull(parts, side, progress),
        reach,
        size: () => sizeOf(parts, side),
      })
    );

  return () => {
    for (const stop of stops) {
      stop();
    }
  };
}
