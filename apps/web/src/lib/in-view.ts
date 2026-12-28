import { useEffect, useState } from 'react';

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
