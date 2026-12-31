import { extension } from '@/components/files/library-tile';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import {
  type LibraryItem,
  libraryThumbnailUrl,
  useRecentLibrary,
} from '@/lib/data/library';
import { uploadThumbnailUrl } from '@/lib/data/uploads';
import { cn } from '@/lib/utils';
import { Check } from 'lucide-react';
import { DropdownMenu } from 'radix-ui';
import { type KeyboardEvent, useState } from 'react';

type Recent = {
  chosen: boolean;
  disabled: boolean;
  item: LibraryItem;
  toggle: () => void;
};

export type Picks = {
  full: boolean;
  isChosen: (id: number) => boolean;
  toggle: (item: LibraryItem) => void;
};

export function useRecents({ full, isChosen, toggle }: Picks) {
  const { items, loading } = useRecentLibrary();

  const recents: Recent[] = items.map((item) => ({
    chosen: isChosen(item.id),
    disabled: full && !isChosen(item.id),
    item,
    toggle: () => toggle(item),
  }));

  return { loading, recents };
}

function tileClass(chosen: boolean) {
  return cn(
    'group relative block aspect-square cursor-pointer overflow-hidden rounded-lg bg-muted focus-ring-inset disabled:pointer-events-none disabled:opacity-40 data-disabled:pointer-events-none data-disabled:opacity-40',
    chosen && 'ring-2 ring-foreground'
  );
}

function thumbnailOf({ id, kind, upload }: LibraryItem) {
  if (kind === 'image') {
    return libraryThumbnailUrl(id);
  }

  return upload?.thumbnail ? uploadThumbnailUrl(upload.id) : undefined;
}

function Picture({ item }: { item: LibraryItem }) {
  const [failed, setFailed] = useState(false);

  const src = thumbnailOf(item);

  if (failed || !src) {
    return (
      <span className='flex size-full items-center justify-center text-xs font-medium text-muted-foreground'>
        {extension(item.name)}
      </span>
    );
  }

  return (
    <img
      alt=''
      className={cn(
        'size-full object-cover transition-transform duration-slow group-hover:scale-105 motion-reduce:transition-none',
        item.kind === 'file' && 'bg-white object-top-left'
      )}
      decoding='async'
      onError={() => setFailed(true)}
      src={src}
    />
  );
}

function TileContent({ chosen, item }: Pick<Recent, 'chosen' | 'item'>) {
  return (
    <>
      <Picture item={item} />
      {chosen && (
        <span className='absolute top-1 right-1 flex size-4 items-center justify-center rounded-full bg-foreground text-background'>
          <Check aria-hidden='true' className='size-3' />
        </span>
      )}
    </>
  );
}

function menuItems(within: Element | null | undefined) {
  return [
    ...(within?.querySelectorAll<HTMLElement>(
      '[role^=menuitem]:not([data-disabled])'
    ) ?? []),
  ];
}

function onTileKeyDown(event: KeyboardEvent<HTMLElement>) {
  const tile = event.currentTarget;
  const tiles = menuItems(tile.parentElement);
  const others = menuItems(tile.closest('[role=menu]')).filter(
    (item) => !tiles.includes(item)
  );
  const at = tiles.indexOf(tile);

  const targets: Record<string, HTMLElement | undefined> = {
    ArrowDown: others[0],
    ArrowLeft: tiles[at - 1],
    ArrowRight: tiles[at + 1],
    ArrowUp: others.at(-1),
  };

  const target = targets[event.key];

  if (target) {
    event.preventDefault();
    target.focus();
  }
}

const strip = 'grid grid-cols-5 gap-2';

export function RecentSkeletons({ className }: { className: string }) {
  return (
    <div aria-busy='true' className={cn(strip, className)}>
      {[0, 1, 2, 3, 4].map((tile) => (
        <Skeleton key={tile} className='aspect-square h-auto rounded-lg' />
      ))}
    </div>
  );
}

export function RecentMenuItems({ recents }: { recents: Recent[] }) {
  return (
    <DropdownMenu.Group
      aria-label='Recent files'
      className={cn(strip, 'p-1.5 pb-2')}
    >
      {recents.map(({ chosen, disabled, item, toggle }) => (
        <DropdownMenu.CheckboxItem
          key={item.id}
          aria-label={item.name}
          checked={chosen}
          className={tileClass(chosen)}
          disabled={disabled}
          onKeyDown={onTileKeyDown}
          onSelect={(event) => {
            event.preventDefault();
            toggle();
          }}
          title={item.name}
        >
          <TileContent chosen={chosen} item={item} />
        </DropdownMenu.CheckboxItem>
      ))}
    </DropdownMenu.Group>
  );
}

export function RecentButtons({ recents }: { recents: Recent[] }) {
  return (
    <fieldset aria-label='Recent files' className={cn(strip, 'px-4 pt-3 pb-2')}>
      {recents.map(({ chosen, disabled, item, toggle }) => (
        <Button
          key={item.id}
          aria-label={item.name}
          aria-pressed={chosen}
          className={cn('size-auto p-0', tileClass(chosen))}
          disabled={disabled}
          onClick={toggle}
          type='button'
          variant='secondary'
        >
          <TileContent chosen={chosen} item={item} />
        </Button>
      ))}
    </fieldset>
  );
}
