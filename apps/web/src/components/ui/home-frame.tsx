import { cn } from '@/lib/utils';
import * as React from 'react';

function HomeFrame({
  above,
  below,
  children,
  className,
  overScene = false,
  ...props
}: React.ComponentProps<'div'> & {
  above: React.ReactNode;
  below?: React.ReactNode;
  overScene?: boolean;
}) {
  return (
    <div
      data-slot='home-frame'
      className={cn(
        '@container-size flex size-full min-h-0 flex-1 scrollbar-gutter-both flex-col overflow-y-auto',
        overScene && 'relative',
        className
      )}
      {...props}
    >
      <div className='mx-auto flex w-full max-w-3xl flex-col px-6 pb-12 phone:min-h-full phone:pb-0'>
        <div
          data-slot='home-above'
          className='flex min-h-home-anchor shrink-0 flex-col items-center justify-end pb-7 text-center phone:min-h-0 phone:grow phone:justify-center phone:pt-7'
        >
          <div className='flex flex-col items-center gap-4' data-lifts=''>
            {above}
          </div>
        </div>
        <div
          data-lifts=''
          data-slot='home-anchor'
          className={cn(
            'not-phone:relative not-phone:z-10 phone:sticky phone:bottom-0 phone:z-10 phone:order-2 phone:bg-background phone:pt-2 phone:pb-safe-6',
            overScene &&
              'phone:-mx-6 phone:bg-transparent phone:bg-linear-to-t phone:from-background phone:from-60% phone:to-transparent phone:px-6'
          )}
        >
          {children}
        </div>
        {below && (
          <div
            data-lifts=''
            data-slot='home-below'
            className='pt-5 phone:order-1 phone:pt-0 phone:pb-2'
          >
            {below}
          </div>
        )}
      </div>
    </div>
  );
}

export { HomeFrame };
