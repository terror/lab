import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { IconButton } from '@/components/ui/icon-button';
import { Ellipsis } from 'lucide-react';
import type { ReactNode } from 'react';

export function Options({
  children,
  name,
}: {
  children: ReactNode;
  name: string;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <IconButton label={`Options for ${name}`} size='icon-sm' tip='Options'>
          <Ellipsis aria-hidden='true' />
        </IconButton>
      </DropdownMenuTrigger>
      <DropdownMenuContent align='end'>{children}</DropdownMenuContent>
    </DropdownMenu>
  );
}
