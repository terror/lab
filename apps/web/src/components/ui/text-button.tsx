import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import * as React from 'react';

function TextButton({
  className,
  ...props
}: Omit<React.ComponentProps<typeof Button>, 'size' | 'variant'>) {
  return (
    <Button
      className={cn(
        'h-auto border-0 p-0 text-xs font-normal hover:bg-transparent',
        className
      )}
      type='button'
      variant='quiet'
      {...props}
    />
  );
}

export { TextButton };
