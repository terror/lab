import type { LibraryItem } from '@/lib/data/library';
import { useMoment } from '@/lib/feel/moment';
import { usePersistentState } from '@/lib/storage';
import { useEffect, useState } from 'react';
import { z } from 'zod';

const seenSchema = z.string().optional();

export function useArrivals(items: LibraryItem[]) {
  const drops = useMoment('places.fresh').on;

  const [seen, setSeen] = usePersistentState(
    'library-seen',
    seenSchema,
    undefined
  );

  const [visit] = useState(() => ({ since: seen, start: Date.now() }));

  const [arrived, setArrived] = useState(false);

  useEffect(() => {
    setSeen(new Date(visit.start).toISOString());
  }, [setSeen, visit.start]);

  const stocked = items.length > 0;

  useEffect(() => {
    if (!stocked) {
      return undefined;
    }

    const frame = requestAnimationFrame(() => setArrived(true));

    return () => cancelAnimationFrame(frame);
  }, [stocked]);

  const fresh = items
    .filter(
      ({ createdAt }) =>
        drops &&
        !arrived &&
        visit.since !== undefined &&
        createdAt > visit.since
    )
    .map(({ id }) => id);

  return (item: LibraryItem) => {
    const order = fresh.indexOf(item.id);

    if (order >= 0) {
      return { kind: 'drop' as const, order };
    }

    return { kind: arrived ? ('fade' as const) : ('still' as const), order: 0 };
  };
}
