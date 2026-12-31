import { useEffect, useState } from 'react';

export function watchView(
  element: Element,
  onChange: (visible: boolean) => void,
  options?: IntersectionObserverInit
) {
  const observer = new IntersectionObserver(
    (entries) => onChange(entries.at(-1)?.isIntersecting ?? true),
    options
  );

  observer.observe(element);

  return () => observer.disconnect();
}

export function useReached(element: Element | null) {
  const [reached, setReached] = useState(false);

  useEffect(() => {
    if (!element || reached) {
      return undefined;
    }

    return watchView(element, setReached);
  }, [element, reached]);

  return reached;
}

export function useInView(element: Element | null, initial = true) {
  const [seen, setSeen] = useState(initial);

  useEffect(
    () => (element ? watchView(element, setSeen) : undefined),
    [element]
  );

  return element === null ? initial : seen;
}
