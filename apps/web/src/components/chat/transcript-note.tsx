import type { ReactNode } from 'react';

export function TranscriptNote({ children }: { children: ReactNode }) {
  return (
    <div className='flex items-center gap-3 text-xs text-muted-foreground'>
      <span className='h-px flex-1 bg-border' />
      {children}
      <span className='h-px flex-1 bg-border' />
    </div>
  );
}
