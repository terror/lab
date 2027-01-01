import {
  type ParsedLocation,
  useLocation,
  useRouter,
} from '@tanstack/react-router';
import { useEffect } from 'react';

const places = new Map<string, number>();
const left = new Set<string>();

function entryOf({ href, state }: ParsedLocation) {
  const { __TSR_key: entry = href } = state;

  return entry;
}

export function useHashScroll() {
  const router = useRouter();
  const hash = useLocation({ select: (location) => location.hash });

  useEffect(() => {
    const entry = entryOf(router.state.location);
    const place = left.has(entry) ? places.get(entry) : undefined;

    const arrive = () => {
      const target = hash ? document.getElementById(hash) : null;

      if (place !== undefined) {
        window.scrollTo(0, place);
      } else if (target) {
        target.scrollIntoView();
      } else {
        window.scrollTo(0, 0);
      }
    };

    const remember = () => {
      if (entryOf(router.state.location) === entry) {
        places.set(entry, window.scrollY);
      }
    };

    const rendered = router.subscribe('onRendered', ({ toLocation }) => {
      if (entryOf(toLocation) === entry) {
        arrive();
      }
    });

    const leaving = router.subscribe('onBeforeNavigate', ({ fromLocation }) => {
      if (fromLocation) {
        left.add(entryOf(fromLocation));
      }
    });

    arrive();
    window.addEventListener('scroll', remember, { passive: true });

    return () => {
      window.removeEventListener('scroll', remember);
      rendered();
      leaving();
    };
  }, [hash, router]);
}
