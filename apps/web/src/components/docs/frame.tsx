import { SeasonalMark } from '@/components/shared/seasonal-mark';
import { Button } from '@/components/ui/button';
import { Link } from '@tanstack/react-router';
import type { ReactNode } from 'react';

export function Frame({
  action,
  children,
  label,
  to,
}: {
  action?: ReactNode;
  children: ReactNode;
  label: string;
  to: string;
}) {
  return (
    <div className='min-h-svh px-6 text-base'>
      <div className='mx-auto max-w-5xl'>
        <header className='flex h-20 items-center justify-between'>
          <Link aria-label={label} className='flex h-11 items-center' to={to}>
            <SeasonalMark className='mt-3' />
          </Link>
          <div className='flex items-center gap-1'>
            {action}
            <Button asChild className='h-11 px-4 text-base' variant='secondary'>
              <Link to='/'>Open Lab</Link>
            </Button>
          </div>
        </header>
        {children}
      </div>
    </div>
  );
}
