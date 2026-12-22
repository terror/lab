import { Button } from '@/components/ui/button';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import * as React from 'react';

function IconButton({
  label,
  tip = label,
  ...props
}: React.ComponentProps<typeof Button> & { label: string; tip?: string }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          aria-label={label}
          size='icon'
          type='button'
          variant='quiet'
          {...props}
        />
      </TooltipTrigger>
      <TooltipContent>{tip}</TooltipContent>
    </Tooltip>
  );
}

export { IconButton };
