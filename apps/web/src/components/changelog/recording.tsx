import { CompactLoadError } from '@/components/shared/load-error';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { Play, X } from 'lucide-react';
import { useState } from 'react';

export function Recording({ title, url }: { title: string; url: string }) {
  const [open, setOpen] = useState(false);
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);

  if (!open) {
    return (
      <Button
        aria-label={`Watch: ${title}`}
        className='mt-2.5'
        onClick={() => setOpen(true)}
        size='sm'
        variant='secondary'
      >
        <Play aria-hidden='true' />
        Watch
      </Button>
    );
  }

  return (
    <div className='mt-3 flex flex-col items-start gap-2.5'>
      {failed ? (
        <CompactLoadError
          className='w-full'
          onRetry={async () => setFailed(false)}
          subject='the video'
        />
      ) : (
        <video
          aria-label={title}
          autoPlay
          className={cn(
            'rounded-card',
            loaded ? 'max-h-160 max-w-full' : 'aspect-video w-full bg-muted'
          )}
          controls
          loop
          muted
          onError={() => setFailed(true)}
          onLoadedMetadata={() => setLoaded(true)}
          playsInline
          src={url}
        />
      )}
      <Button
        onClick={() => {
          setOpen(false);
          setFailed(false);
          setLoaded(false);
        }}
        size='sm'
        variant='secondary'
      >
        <X aria-hidden='true' />
        Close
      </Button>
    </div>
  );
}
