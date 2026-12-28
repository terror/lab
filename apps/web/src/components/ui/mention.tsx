import { cn } from '@/lib/utils';
import * as React from 'react';

function Mention({ className, ...props }: React.ComponentProps<'span'>) {
  return (
    <span
      data-slot='mention'
      className={cn(
        'rounded-sm bg-spark-blue-wash px-1 font-medium text-spark-blue-ink',
        className
      )}
      {...props}
    />
  );
}

export { Mention };
