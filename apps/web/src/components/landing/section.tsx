import { cn } from '@/lib/utils';
import type { ReactNode } from 'react';

export function Section({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={cn('px-3 py-10 md:px-10 md:py-16 xl:px-14', className)}>
      {children}
    </section>
  );
}

export function Say({
  children,
  title,
}: {
  children: ReactNode;
  title: string;
}) {
  return (
    <div className='w-full max-w-120'>
      <h2 className='text-3xl/9 font-semibold tracking-tight text-balance md:text-4xl/10'>
        {title}
      </h2>
      <div className='mt-3 flex flex-col gap-3 text-base/6.5 text-pretty text-muted-foreground md:mt-4 md:text-lg/7'>
        {children}
      </div>
    </div>
  );
}
