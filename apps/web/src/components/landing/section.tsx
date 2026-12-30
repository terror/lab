import { cn } from '@/lib/utils';
import type { ReactNode } from 'react';

const sides = {
  left: 'border-l-4 pl-2 md:pl-9 xl:pl-13',
  right: 'border-r-4 pr-2 md:pr-9 xl:pr-13',
};

export function Section({
  children,
  className,
  side,
}: {
  children: ReactNode;
  className?: string;
  side: keyof typeof sides;
}) {
  return (
    <section
      className={cn(
        'border-b-4 border-shelf px-3 py-14 md:px-10 md:py-24 xl:px-14',
        sides[side],
        className
      )}
    >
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
