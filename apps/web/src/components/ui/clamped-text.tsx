import { cn } from '@/lib/utils';

import { useClamped } from './use-clamped';

export function ClampedText({ children }: { children: string }) {
  const { cut, expanded, ref, toggle } = useClamped<HTMLParagraphElement>();

  return (
    <div className='flex flex-col items-start gap-1'>
      <p
        className={cn(
          'text-sm whitespace-pre-wrap text-muted-foreground',
          !expanded && 'line-clamp-3'
        )}
        ref={ref}
      >
        {expanded ? children : children.replace(/\n\s*\n/g, '\n')}
      </p>
      {cut && (
        <button
          className='text-xs text-muted-foreground transition-colors hover:text-foreground'
          onClick={toggle}
          type='button'
        >
          {expanded ? 'Show less' : 'Show more'}
        </button>
      )}
    </div>
  );
}
