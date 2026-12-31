import { useTheme } from '@/lib/theme';
import type { ReactNode } from 'react';

import { LabMark } from './ui/lab-mark';

export function StandalonePage({ children }: { children: ReactNode }) {
  useTheme();

  return (
    <main className='flex min-h-svh items-center justify-center p-6'>
      <div className='flex w-full max-w-sm flex-col items-center gap-8 text-center'>
        <LabMark />
        {children}
      </div>
    </main>
  );
}
