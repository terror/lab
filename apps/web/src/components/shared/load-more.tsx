import { CompactLoadError } from '@/components/shared/load-error';
import type { PagedList } from '@/lib/data/paged-list';
import { assertNever } from '@lab/protocol/assert';
import { useEffect, useRef } from 'react';

export function LoadMore({ onLoadMore }: { onLoadMore: () => void }) {
  const sentinel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const element = sentinel.current;

    if (!element) {
      return undefined;
    }

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) {
          onLoadMore();
        }
      },
      { rootMargin: '400px' }
    );

    observer.observe(element);

    return () => observer.disconnect();
  }, [onLoadMore]);

  return <div ref={sentinel} className='h-px shrink-0' />;
}

export function MorePages({
  className,
  list,
  subject,
}: {
  className?: string;
  list: PagedList<unknown>;
  subject: string;
}) {
  if (list.status !== 'ready') {
    return null;
  }

  const { next } = list;

  switch (next.status) {
    case 'failed':
      return (
        <CompactLoadError
          className={className}
          onRetry={next.load}
          subject={subject}
        />
      );
    case 'idle':
      return <LoadMore onLoadMore={() => void next.load()} />;
    case 'loading':
    case 'none':
      return null;
    default:
      return assertNever(next);
  }
}
