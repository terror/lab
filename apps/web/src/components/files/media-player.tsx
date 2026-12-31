import { cn } from '@/lib/utils';
import { type ReactNode, useState } from 'react';

export function isMedia(mimeType: string | null | undefined) {
  return /^(audio|video)\//.test(mimeType ?? '');
}

export function MediaPlayer({
  className,
  fallback,
  mimeType,
  name,
  url,
}: {
  className?: string;
  fallback?: ReactNode;
  mimeType: string;
  name: string;
  url: string;
}) {
  const [status, setStatus] = useState<'failed' | 'loaded' | 'loading'>(
    'loading'
  );

  if (status === 'failed') {
    return fallback;
  }

  const media = {
    'aria-label': name,
    controls: true,
    onError: () => setStatus('failed'),
    preload: 'metadata',
  };

  if (mimeType.startsWith('audio/')) {
    return <audio className='w-full max-w-sm' src={url} {...media} />;
  }

  return (
    <video
      className={cn(
        'rounded-card bg-black',
        status === 'loaded' ? 'max-w-full' : 'aspect-video w-full max-w-lg',
        className
      )}
      onLoadedMetadata={() => setStatus('loaded')}
      playsInline
      src={`${url}#t=0.001`}
      {...media}
    />
  );
}
