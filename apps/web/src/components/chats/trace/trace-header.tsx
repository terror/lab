import {
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import type { ReactNode } from 'react';

export function TraceHeader({
  children,
  summary,
  title = 'Trace',
}: {
  children?: ReactNode;
  summary: string;
  title?: string;
}) {
  return (
    <SheetHeader className='shrink-0 gap-2 border-b py-3 lg:flex-row lg:items-center lg:pr-12'>
      <div className='flex min-h-7 min-w-0 flex-1 items-center gap-2 pr-8 lg:pr-0'>
        <SheetTitle className='shrink-0'>{title}</SheetTitle>
        <SheetDescription className='truncate text-xs tabular-nums'>
          {summary}
        </SheetDescription>
      </div>
      {children && <div className='flex items-center gap-2'>{children}</div>}
    </SheetHeader>
  );
}
