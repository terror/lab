import { type RefObject, useLayoutEffect, useRef, useState } from 'react';

import { type Area, CENTER, GAP, type Rect } from './home-layout';

const HEADING = 560;

const MARGIN = 24;

function inside(element: Element, within: DOMRect): Rect {
  const { height, left, top, width } = element.getBoundingClientRect();

  return { height, width, x: left - within.left, y: top - within.top };
}

function isEqual(a: Area | undefined, b: Area) {
  return JSON.stringify(a) === JSON.stringify(b);
}

export function useArea(): {
  area?: Area;
  board: RefObject<HTMLUListElement | null>;
} {
  const board = useRef<HTMLUListElement>(null);
  const [area, setArea] = useState<Area>();

  useLayoutEffect(() => {
    const element = board.current;
    const frame = element?.closest<HTMLElement>('[data-slot=home-frame]');
    const anchor = frame?.querySelector<HTMLElement>('[data-slot=home-anchor]');
    const heading = frame?.querySelector('[data-slot=home-above] > div');

    if (!element || !frame || !anchor || !heading) {
      return undefined;
    }

    let resting = Infinity;

    const measure = () => {
      const sticky = getComputedStyle(anchor).position === 'sticky';

      resting = Math.min(resting, anchor.offsetHeight);
      element.style.marginTop = sticky
        ? ''
        : `${resting - anchor.offsetHeight}px`;

      const at = element.getBoundingClientRect();
      const edge = frame.getBoundingClientRect();
      const left = edge.left + frame.clientLeft + MARGIN - at.left;
      const right = left + frame.clientWidth - MARGIN * 2;
      const phone = sticky || right - left < CENTER;

      const above = inside(heading, at);
      const width = Math.max(above.width, HEADING);

      const next: Area = phone
        ? { blocks: [], left: 0, phone, right: at.width, top: 0 }
        : {
            blocks: [
              { ...inside(anchor, at), height: resting },
              { ...above, width, x: (at.width - width) / 2 },
            ],
            left,
            phone,
            right,
            top: edge.top - frame.scrollTop - at.top + GAP,
          };

      setArea((current) => (isEqual(current, next) ? current : next));
    };

    measure();

    const observer = new ResizeObserver(measure);

    observer.observe(frame);
    observer.observe(anchor);
    observer.observe(heading);

    return () => observer.disconnect();
  }, []);

  return { area, board };
}
