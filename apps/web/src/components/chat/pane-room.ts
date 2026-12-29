import { useMediaQuery } from '@/lib/media';
import { useLayoutEffect, useState } from 'react';

const PANE_ROOM = 720;

export function usePaneRoom() {
  const desktop = useMediaQuery('(min-width: 768px)');

  const [split, setSplit] = useState<HTMLDivElement | null>(null);

  const [roomy, setRoomy] = useState<boolean>();

  useLayoutEffect(() => {
    if (!split) {
      return undefined;
    }

    const measure = () => setRoomy(split.clientWidth >= PANE_ROOM);

    measure();

    const observer = new ResizeObserver(measure);

    observer.observe(split);

    return () => observer.disconnect();
  }, [split]);

  return { beside: desktop ? roomy : false, desktop, setSplit };
}

export type PaneRoom = ReturnType<typeof usePaneRoom>;
