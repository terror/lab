import { useSearch } from '@/components/search/search-provider';
import { Kbd } from '@/components/ui/kbd';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { useShortcutKeys } from '@/lib/data/shortcuts';
import { ariaShortcut } from '@/lib/shortcuts';
import { Search } from 'lucide-react';
import type { ReactNode } from 'react';

type Side = 'bottom' | 'right';

export const railItem =
  'hit-area relative flex size-9 items-center justify-center rounded-lg text-sidebar-foreground transition-colors hover:bg-sidebar-accent';

export function RailButton({
  children,
  label,
  onClick,
  shortcut,
  side = 'bottom',
}: {
  children: ReactNode;
  label: string;
  onClick: () => void;
  shortcut?: string[];
  side?: Side;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          aria-keyshortcuts={shortcut && ariaShortcut(shortcut)}
          aria-label={label}
          className={railItem}
          onClick={onClick}
          type='button'
        >
          {children}
        </button>
      </TooltipTrigger>
      <TooltipContent side={side}>
        {label}
        {shortcut && <Kbd>{shortcut.join('')}</Kbd>}
      </TooltipContent>
    </Tooltip>
  );
}

export function SearchButton({
  onOpen,
  side,
}: {
  onOpen?: () => void;
  side?: Side;
}) {
  const { openSearch } = useSearch();
  const keys = useShortcutKeys().search;

  return (
    <RailButton
      label='Search'
      onClick={() => {
        onOpen?.();
        openSearch();
      }}
      shortcut={keys}
      side={side}
    >
      <Search aria-hidden='true' className='size-4' />
    </RailButton>
  );
}
