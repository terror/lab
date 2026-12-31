import { CompactLoadError } from '@/components/shared/load-error';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { Play, X } from 'lucide-react';
import { useState } from 'react';

export function Recording({ title, url }: { title: string; url: string }) {
  const [state, setState] = useState<
    'closed' | 'failed' | 'loading' | 'playing'
  >('closed');

  if (state === 'closed') {
    return (
      <Button
        aria-label={`Watch: ${title}`}
        className='mt-2.5'
        onClick={() => setState('loading')}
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
      {state === 'failed' ? (
        <CompactLoadError
          className='w-full'
          onRetry={async () => setState('loading')}
          subject='the video'
        />
      ) : (
        <video
          aria-label={title}
          autoPlay
          className={cn(
            'rounded-card',
            state === 'playing'
              ? 'max-h-160 max-w-full'
              : 'aspect-video w-full bg-muted'
          )}
          controls
          loop
          muted
          onError={() => setState('failed')}
          onLoadedMetadata={() => setState('playing')}
          playsInline
          src={url}
        />
      )}
      <Button onClick={() => setState('closed')} size='sm' variant='secondary'>
        <X aria-hidden='true' />
        Close
      </Button>
    </div>
  );
}
