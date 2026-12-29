import { IconButton } from '@/components/ui/icon-button';
import { copyText } from '@/lib/clipboard';
import { useMoment } from '@/lib/feel/moment';
import { notifyError } from '@/lib/feel/notify';
import { cn } from '@/lib/utils';
import { type ComponentProps, useEffect, useState } from 'react';

function CopyIcon({ copied, still }: { copied: boolean; still: boolean }) {
  return (
    <svg
      aria-hidden='true'
      className='size-4 overflow-visible'
      data-still={still || undefined}
      data-slot='copy-icon'
      data-state={copied ? 'copied' : 'idle'}
      fill='none'
      stroke='currentColor'
      strokeLinecap='round'
      strokeLinejoin='round'
      strokeWidth='2'
      viewBox='0 0 24 24'
    >
      <path
        d='M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2'
        data-part='back'
      />
      <rect data-part='front' height='14' rx='2' width='14' x='8' y='8' />
      <path d='M20 6 9 17l-5-5' data-part='check' pathLength='1' />
    </svg>
  );
}

export function CopyAction({
  label = 'Copy',
  size,
  text,
}: {
  label?: string;
  size?: ComponentProps<typeof IconButton>['size'];
  text: string;
}) {
  const [copied, setCopied] = useState(false);
  const fold = useMoment('copy.fold').on;

  useEffect(() => {
    if (!copied) {
      return undefined;
    }

    const timer = window.setTimeout(() => setCopied(false), 1_600);

    return () => window.clearTimeout(timer);
  }, [copied]);

  return (
    <>
      <IconButton
        className={cn(copied && 'text-foreground')}
        label={copied ? 'Copied' : label}
        onClick={() => {
          void copyText(text)
            .then(() => setCopied(true))
            .catch((error: Error) => notifyError(error.message));
        }}
        size={size ?? 'icon'}
      >
        <CopyIcon copied={copied} still={!fold} />
      </IconButton>
      <span aria-live='polite' className='sr-only'>
        {copied ? 'Copied' : ''}
      </span>
    </>
  );
}
