import { useEffect, useState } from 'react';

export function useReached(element: Element | null) {
  const [reached, setReached] = useState(false);

  useEffect(() => {
    if (!element) {
      return undefined;
    }

    const observer = new IntersectionObserver(([entry]) => {
      if (entry?.isIntersecting) {
        setReached(true);
        observer.disconnect();
      }
    });

    observer.observe(element);

    return () => observer.disconnect();
  }, [element]);

  return reached;
}

export function useInView(element: Element | null, initial = true) {
  const [seen, setSeen] = useState(initial);

  useEffect(() => {
    if (!element) {
      return undefined;
    }

    const observer = new IntersectionObserver(([entry]) =>
      setSeen(entry?.isIntersecting ?? true)
    );

    observer.observe(element);

    return () => observer.disconnect();
  }, [element]);

  return element === null ? initial : seen;
}
