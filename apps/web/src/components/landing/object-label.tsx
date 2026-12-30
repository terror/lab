import { cn } from '@/lib/utils';
import type { ReactNode } from 'react';

export const objectButton =
  'h-auto shrink-0 flex-col justify-end gap-0 rounded-card p-0 text-center whitespace-normal text-muted-foreground hover:text-foreground hover:no-underline aria-pressed:text-foreground';

export function ObjectLabel({
  children,
  className,
  label,
  labelClassName,
}: {
  children: ReactNode;
  className: string;
  label: string;
  labelClassName?: string;
}) {
  return (
    <>
      <span
        data-part='object'
        className={cn(
          'relative block transition group-hover/button:-translate-y-1 motion-reduce:transition-none',
          className
        )}
      >
        {children}
      </span>
      <span
        className={cn(
          'h-22 w-full pt-3 text-sm/5 text-balance md:h-24 md:pt-4',
          labelClassName
        )}
      >
        {label}
      </span>
    </>
  );
}
