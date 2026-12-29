import { useLayoutEffect, useRef, useState } from 'react';

export function useClamped<Box extends HTMLElement>() {
  const ref = useRef<Box>(null);

  const [expanded, setExpanded] = useState(false);
  const [overflowing, setOverflowing] = useState(false);

  useLayoutEffect(() => {
    const element = ref.current;

    if (!element || expanded) {
      return undefined;
    }

    const measure = () =>
      setOverflowing(element.scrollHeight > element.clientHeight);

    measure();

    const observer = new ResizeObserver(measure);

    observer.observe(element);

    return () => observer.disconnect();
  });

  return {
    cut: overflowing || expanded,
    expanded,
    ref,
    toggle: () => setExpanded(!expanded),
  };
}
