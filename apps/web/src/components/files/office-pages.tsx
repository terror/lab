import { LoadError } from '@/components/shared/load-error';
import { Skeleton } from '@/components/ui/skeleton';
import { uploadPageUrl } from '@/lib/data/uploads';
import { type ReactNode, useState } from 'react';

const MAX_PAGES = 50;

type Status = 'ended' | 'error' | 'loading';

async function isMissing(url: string) {
  try {
    const { status } = await fetch(url);

    return status === 404;
  } catch {
    return false;
  }
}

export function OfficePages({
  fallback,
  name,
  uploadId,
}: {
  fallback: ReactNode;
  name: string;
  uploadId: string;
}) {
  const [loaded, setLoaded] = useState(0);
  const [status, setStatus] = useState<Status>('loading');

  if (status === 'ended' && loaded === 0) {
    return fallback;
  }

  const shown = status === 'loading' ? Math.min(loaded + 1, MAX_PAGES) : loaded;

  return (
    <div className='flex max-h-128 flex-col items-center gap-3 overflow-y-auto rounded-xl bg-muted p-3'>
      {status === 'loading' && loaded === 0 && (
        <>
          <span className='sr-only'>Loading {name}</span>
          <Skeleton className='aspect-video h-auto w-full rounded-md' />
        </>
      )}
      {Array.from({ length: shown }, (_, index) => {
        const page = index + 1;
        const url = uploadPageUrl(uploadId, page);

        return (
          <img
            key={page}
            alt={`Page ${page}`}
            className='max-w-full rounded-md bg-white shadow-sm'
            loading='lazy'
            onError={() => {
              void isMissing(url).then((missing) =>
                setStatus(missing ? 'ended' : 'error')
              );
            }}
            onLoad={() => setLoaded((count) => Math.max(count, page))}
            src={url}
          />
        );
      })}
      {status === 'error' && (
        <LoadError
          onRetry={async () => setStatus('loading')}
          subject='this file'
        />
      )}
      {loaded === MAX_PAGES && (
        <p className='py-1 text-center text-sm text-muted-foreground'>
          These are the first {MAX_PAGES} pages. Download the file to see the
          rest.
        </p>
      )}
    </div>
  );
}
