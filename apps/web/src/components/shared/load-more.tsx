import { CompactLoadError } from '@/components/shared/load-error';
import type { PagedList } from '@/lib/data/paged-list';
import { watchView } from '@/lib/in-view';
import { assertNever } from '@lab/protocol/assert';
import { useEffect, useRef } from 'react';

export function LoadMore({ onLoadMore }: { onLoadMore: () => void }) {
  const sentinel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!sentinel.current) {
      return undefined;
    }

    return watchView(
      sentinel.current,
      (visible) => {
        if (visible) {
          onLoadMore();
        }
      },
      { rootMargin: '400px' }
    );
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
