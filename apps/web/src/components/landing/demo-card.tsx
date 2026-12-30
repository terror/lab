import { cn } from '@/lib/utils';
import type { ReactNode } from 'react';

export function DemoCard({
  children,
  className,
  detail,
  label,
  title = label,
}: {
  children: ReactNode;
  className?: string;
  detail?: string;
  label: string;
  title?: string;
}) {
  return (
    <section
      aria-label={label}
      className={cn('overflow-hidden rounded-card bg-foreground/4', className)}
    >
      <div className='flex items-start justify-between gap-4 px-4 pt-3.5 md:px-5 md:pt-4'>
        <div>
          <h3 aria-live='polite' className='text-base font-medium'>
            {title}
          </h3>
          {detail && <p className='text-sm text-muted-foreground'>{detail}</p>}
        </div>
        <p className='text-sm/6 text-muted-foreground'>Example</p>
      </div>
      {children}
    </section>
  );
}
