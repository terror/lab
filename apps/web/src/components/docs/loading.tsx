import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';

import { Frame } from './frame';

export function ProseSkeleton() {
  return (
    <div aria-busy='true' className='flex flex-col gap-5'>
      <Skeleton className='h-9 w-2/3 rounded-lg md:h-11' />
      <Skeleton className='h-4' />
      <Skeleton className='h-4 w-5/6' />
    </div>
  );
}

export function DocsLoading({ path }: { path: string }) {
  return (
    <Frame label='All documentation' to='/docs'>
      <main
        className={cn(
          'pt-6 pb-24 md:pt-10',
          path === '' ? 'max-w-3xl' : 'max-w-2xl md:ml-68'
        )}
      >
        <ProseSkeleton />
      </main>
    </Frame>
  );
}
