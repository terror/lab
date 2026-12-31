import { LoadError } from '@/components/shared/load-error';
import { UnavailableNotice } from '@/components/shared/unavailable';
import { Skeleton } from '@/components/ui/skeleton';
import { renderPage, openPdf } from '@/lib/files/pdf';
import { assertNever } from '@lab/protocol/assert';
import { useEffect, useRef, useState } from 'react';

const MAX_PAGES = 50;

type Status = 'error' | 'loading' | 'missing' | 'ready';

function Notice({
  onRetry,
  status,
}: {
  onRetry: () => Promise<unknown>;
  status: Status;
}) {
  switch (status) {
    case 'error':
      return <LoadError onRetry={onRetry} subject='this PDF' />;
    case 'loading':
      return (
        <>
          <span className='sr-only'>Loading PDF</span>
          <Skeleton className='aspect-3/4 h-auto w-full rounded-md' />
        </>
      );
    case 'missing':
      return <UnavailableNotice subject='file' />;
    case 'ready':
      return null;
    default:
      return assertNever(status);
  }
}

export function PdfPages({ url }: { url: string }) {
  const pages = useRef<HTMLDivElement>(null);

  const [attempt, setAttempt] = useState(0);
  const [status, setStatus] = useState<Status>('loading');
  const [cut, setCut] = useState(false);

  useEffect(() => {
    const element = pages.current;

    if (!element) {
      return undefined;
    }

    const controller = new AbortController();

    const { signal } = controller;

    setStatus('loading');
    setCut(false);

    const loading = (async () => {
      const response = await fetch(url, {
        cache: attempt === 0 ? 'default' : 'reload',
        signal,
      });

      if (response.status === 404) {
        setStatus('missing');

        return;
      }

      if (!response.ok) {
        throw new Error('Unable to load PDF');
      }

      const task = await openPdf(new Uint8Array(await response.arrayBuffer()));

      const destroy = () => void task.destroy();

      if (signal.aborted) {
        destroy();

        return;
      }

      signal.addEventListener('abort', destroy, { once: true });

      const document = await task.promise;

      const width = element.clientWidth * window.devicePixelRatio;

      for (
        let number = 1;
        number <= Math.min(document.numPages, MAX_PAGES) && !signal.aborted;
        number += 1
      ) {
        const canvas = window.document.createElement('canvas');

        canvas.ariaLabel = `Page ${number}`;
        canvas.className = 'w-full rounded-md bg-white shadow-sm';
        canvas.role = 'img';

        await renderPage(document, number, canvas, width);

        if (!signal.aborted) {
          element.append(canvas);
          setStatus('ready');
        }
      }

      if (!signal.aborted) {
        setCut(document.numPages > MAX_PAGES);
      }
    })();

    loading.catch(() => {
      if (!signal.aborted) {
        setStatus('error');
      }
    });

    return () => {
      controller.abort();
      element.replaceChildren();
    };
  }, [attempt, url]);

  return (
    <div className='flex max-h-128 flex-col gap-3 overflow-y-auto rounded-xl bg-muted p-3'>
      <Notice
        onRetry={async () => setAttempt((count) => count + 1)}
        status={status}
      />
      <div ref={pages} className='flex flex-col gap-3' />
      {cut && (
        <p className='py-1 text-center text-sm text-muted-foreground'>
          These are the first {MAX_PAGES} pages. Download the PDF to see the
          rest.
        </p>
      )}
    </div>
  );
}
