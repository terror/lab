import { cn } from '@/lib/utils';
import type { ReactNode } from 'react';

export function Say({
  children,
  className,
  title,
}: {
  children: ReactNode;
  className?: string;
  title: string;
}) {
  return (
    <div className={cn('w-full max-w-110', className)}>
      <h2 className='text-3xl/9 font-semibold tracking-tight text-balance md:text-4xl/10'>
        {title}
      </h2>
      <div className='mt-3 flex flex-col gap-3 text-base/6.5 text-pretty text-muted-foreground md:mt-4 md:gap-4 md:text-lg/7'>
        {children}
      </div>
    </div>
  );
}
