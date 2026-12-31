import { Skeleton } from '@/components/ui/skeleton';
import { type LibraryItem, libraryThumbnailUrl } from '@/lib/data/library';
import { uploadThumbnailUrl } from '@/lib/data/uploads';
import { spring } from '@/lib/feel/motion';
import { cn } from '@/lib/utils';
import { assertNever } from '@lab/protocol/assert';
import { Check } from 'lucide-react';
import { m } from 'motion/react';
import { useState } from 'react';

export function extension(name: string) {
  const dot = name.lastIndexOf('.');

  return dot > 0 ? name.slice(dot + 1).toUpperCase() : 'TXT';
}

function FileTile({ item }: { item: LibraryItem }) {
  return (
    <div className='flex size-full flex-col gap-2 p-3 text-left'>
      <span className='self-start rounded-md bg-background px-1.5 py-0.5 text-xs font-medium text-muted-foreground'>
        {extension(item.name)}
      </span>
      <p className='line-clamp-6 min-h-0 font-mono text-xs/relaxed break-all whitespace-pre-wrap text-muted-foreground'>
        {item.preview}
      </p>
      <span className='mt-auto truncate text-sm font-medium'>{item.name}</span>
    </div>
  );
}

function DocumentTile({
  item,
  uploadId,
}: {
  item: LibraryItem;
  uploadId: string;
}) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return <FileTile item={item} />;
  }

  return (
    <>
      <img
        alt=''
        className='size-full bg-white object-cover object-top-left transition-transform duration-slow group-hover:scale-105 motion-reduce:transition-none'
        decoding='async'
        loading='lazy'
        onError={() => setFailed(true)}
        src={uploadThumbnailUrl(uploadId)}
      />
      <span className='absolute top-3 left-3 rounded-md bg-background px-1.5 py-0.5 text-xs font-medium text-muted-foreground'>
        {extension(item.name)}
      </span>
      <span className='absolute inset-x-0 bottom-0 truncate bg-linear-to-t from-black/70 px-3 pt-8 pb-2.5 text-left text-sm font-medium text-white'>
        {item.name}
      </span>
    </>
  );
}

function TileContent({
  item,
  layoutId,
}: {
  item: LibraryItem;
  layoutId?: string;
}) {
  switch (item.kind) {
    case 'file':
      return item.upload?.thumbnail ? (
        <DocumentTile item={item} uploadId={item.upload.id} />
      ) : (
        <FileTile item={item} />
      );
    case 'image':
      return (
        <>
          <m.span
            className='block size-full'
            layoutId={layoutId}
            transition={spring.glide}
          >
            <img
              alt=''
              className='size-full object-cover transition-transform duration-slow group-hover:scale-105 motion-reduce:transition-none'
              decoding='async'
              loading='lazy'
              src={libraryThumbnailUrl(item.id)}
            />
          </m.span>
          <span className='absolute inset-x-0 bottom-0 truncate bg-linear-to-t from-black/60 px-3 pt-6 pb-2 text-left text-xs font-medium text-white hover-reveal group-hover:opacity-100 group-has-focus-visible:opacity-100'>
            {item.name}
          </span>
        </>
      );
    default:
      return assertNever(item.kind);
  }
}

export function Tile({
  disabled,
  item,
  layoutId,
  onOpen,
  selected,
}: {
  disabled?: boolean;
  item: LibraryItem;
  layoutId?: string;
  onOpen: () => void;
  selected?: boolean;
}) {
  return (
    <div
      className={cn(
        'group relative aspect-square overflow-hidden rounded-xl bg-muted ring-1 ring-foreground/10 has-disabled:opacity-40',
        selected && 'ring-2 ring-foreground'
      )}
    >
      {selected && (
        <span className='absolute top-2 right-2 z-10 flex size-5 items-center justify-center rounded-full bg-foreground text-background'>
          <Check aria-hidden='true' className='size-3.5' />
        </span>
      )}
      <TileContent item={item} layoutId={layoutId} />
      <button
        aria-label={item.name}
        aria-pressed={selected}
        className='absolute inset-0 z-20 rounded-xl focus-ring-inset'
        disabled={disabled}
        onClick={onOpen}
        type='button'
      />
    </div>
  );
}

export function TileSkeletons({ className }: { className: string }) {
  return (
    <div aria-busy='true' className={className}>
      {[0, 1, 2, 3].map((tile) => (
        <Skeleton key={tile} className='aspect-square h-auto rounded-xl' />
      ))}
    </div>
  );
}
