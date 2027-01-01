import { cn } from '@/lib/utils';

export function Description({
  children,
  className,
}: {
  children: string;
  className?: string;
}) {
  return (
    <p className={cn('text-pretty text-muted-foreground', className)}>
      {children.split('`').map((part, index) =>
        index % 2 === 1 ? (
          <code key={index} className='font-mono text-sm text-foreground'>
            {part}
          </code>
        ) : (
          part
        )
      )}
    </p>
  );
}
