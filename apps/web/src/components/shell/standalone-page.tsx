import { LabMark } from '@/components/ui/lab-mark';
import type { ReactNode } from 'react';

export function StandalonePage({ children }: { children: ReactNode }) {
  return (
    <main className='flex min-h-svh items-center justify-center bg-background p-6'>
      <div className='flex w-full max-w-sm animate-in flex-col items-center gap-8 px-8 py-10 text-center duration-story fade-in slide-in-from-bottom-2'>
        <LabMark className='size-12' />
        {children}
      </div>
    </main>
  );
}
