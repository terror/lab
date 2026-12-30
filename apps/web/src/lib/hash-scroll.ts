import { useLocation } from '@tanstack/react-router';
import { useEffect } from 'react';

export function useHashScroll() {
  const hash = useLocation({ select: (location) => location.hash });

  useEffect(() => {
    const target = hash ? document.getElementById(hash) : null;

    if (target) {
      target.scrollIntoView();
    } else {
      window.scrollTo(0, 0);
    }
  }, [hash]);
}
