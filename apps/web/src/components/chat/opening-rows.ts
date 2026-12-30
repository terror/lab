import {
  type RefObject,
  useDeferredValue,
  useLayoutEffect,
  useState,
} from 'react';

export const OPENING_ROWS = 6;

export function useRowsHeldBack(
  count: number,
  viewport: RefObject<HTMLElement | null>,
  whole: boolean
) {
  const rest = useDeferredValue(count > 0, false);

  const [short, setShort] = useState(false);

  const held = whole || rest || short ? 0 : Math.max(0, count - OPENING_ROWS);

  useLayoutEffect(() => {
    const root = viewport.current;

    if (held === 0 || !root) {
      return;
    }

    const measure = () => setShort(root.scrollHeight <= root.clientHeight);

    measure();
  }, [held, viewport]);

  return held;
}
