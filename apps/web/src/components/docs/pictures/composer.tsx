import { ArrowUp, ChevronDown, Mic, Plus } from 'lucide-react';
import type { ReactNode } from 'react';

import { itemsOf } from '../blocks';
import { Markdown } from '../prose';

function Mark({ children }: { children: ReactNode }) {
  return (
    <span className='flex size-6 shrink-0 items-center justify-center rounded-full bg-foreground text-xs font-semibold text-background'>
      {children}
    </span>
  );
}

function Spot({ children, number }: { children: ReactNode; number: number }) {
  return (
    <span className='flex flex-col items-center gap-1.5'>
      <span className='flex h-8 items-center'>{children}</span>
      <Mark>{number}</Mark>
    </span>
  );
}

export function ComposerPicture({ source }: { source: string }) {
  return (
    <div className='py-2'>
      <div
        aria-hidden
        className='rounded-3xl border bg-background px-4 pt-4 pb-3.5 shadow-sm'
      >
        <div className='flex items-center justify-between gap-3'>
          <span className='text-muted-foreground'>Ask anything…</span>
          <Mark>2</Mark>
        </div>
        <div className='mt-5 flex items-start justify-between'>
          <Spot number={1}>
            <Plus className='size-5' />
          </Spot>
          <span className='flex gap-4'>
            <Spot number={3}>
              <span className='flex items-center gap-1 text-sm font-medium'>
                Model
                <ChevronDown className='size-4 text-muted-foreground' />
              </span>
            </Spot>
            <Spot number={4}>
              <Mic className='size-4.5' />
            </Spot>
            <Spot number={5}>
              <span className='flex size-8 items-center justify-center rounded-full bg-primary text-primary-foreground'>
                <ArrowUp className='size-4.5' />
              </span>
            </Spot>
          </span>
        </div>
      </div>
      <ol className='mt-5 flex flex-col gap-3'>
        {itemsOf(source).map(({ line, name }, index) => (
          <li key={name} className='flex gap-3'>
            <span className='mt-0.5'>
              <Mark>{index + 1}</Mark>
            </span>
            <div className='min-w-0 flex-1'>
              <Markdown>{line}</Markdown>
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}
