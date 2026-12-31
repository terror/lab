import { FileLoadError } from '@/components/files/file-load-error';
import { MediaPlayer, isMedia } from '@/components/files/media-player';
import { NoPreview } from '@/components/files/no-preview';
import { OfficePages } from '@/components/files/office-pages';
import { PdfPages } from '@/components/files/pdf-pages';
import { PictureScreen } from '@/components/files/picture-screen';
import { TextFile } from '@/components/files/text-file';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { IconButton } from '@/components/ui/icon-button';
import { Skeleton } from '@/components/ui/skeleton';
import { documentKindFor } from '@/lib/data/documents';
import {
  type LibraryItem,
  isBinary,
  libraryItemUrl,
  libraryOriginalUrl,
  libraryTextQueryOptions,
  libraryThumbnailUrl,
} from '@/lib/data/library';
import { uploadUrl } from '@/lib/data/uploads';
import { spring } from '@/lib/feel/motion';
import { formatBytes, shortDate } from '@/lib/format';
import { usePhone } from '@/lib/media';
import { cn } from '@/lib/utils';
import { assertNever } from '@lab/protocol/assert';
import { conversationTitle } from '@lab/protocol/chats';
import { useQuery } from '@tanstack/react-query';
import { Link, useLocation } from '@tanstack/react-router';
import { ChevronLeft, ChevronRight, Download } from 'lucide-react';
import { m } from 'motion/react';
import {
  type RefObject,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
} from 'react';

function TextPreview({ item }: { item: LibraryItem }) {
  const text = useQuery(libraryTextQueryOptions(item.id));

  if (text.isPending) {
    return <Skeleton className='h-48 rounded-xl' />;
  }

  if (text.isLoadingError) {
    return <FileLoadError error={text.error} onRetry={() => text.refetch()} />;
  }

  if (isBinary(item, text.data)) {
    return <NoPreview />;
  }

  return <TextFile name={item.name} text={text.data} />;
}

function FilePreview({ item }: { item: LibraryItem }) {
  const { id, name, upload } = item;

  if (upload?.mimeType === 'application/pdf') {
    return <PdfPages url={libraryOriginalUrl(id)} />;
  }

  if (upload && documentKindFor(upload.mimeType)) {
    return (
      <OfficePages
        key={id}
        fallback={<TextPreview item={item} />}
        name={name}
        uploadId={upload.id}
      />
    );
  }

  if (upload?.mimeType && isMedia(upload.mimeType)) {
    return (
      <div className='flex justify-center'>
        <MediaPlayer
          key={id}
          className='max-h-128'
          fallback={<NoPreview />}
          mimeType={upload.mimeType}
          name={name}
          url={uploadUrl(upload.id)}
        />
      </div>
    );
  }

  return <TextPreview item={item} />;
}

function ImagePreview({ grow, item }: { grow: boolean; item: LibraryItem }) {
  const [loaded, setLoaded] = useState(false);

  const url = libraryItemUrl(item.id);

  return (
    <div className='flex justify-center rounded-xl bg-muted'>
      <m.img
        alt={item.name}
        className='max-h-128 rounded-xl object-contain'
        layoutId={grow ? `library-${item.id}` : undefined}
        src={loaded ? url : libraryThumbnailUrl(item.id)}
        transition={spring.glide}
      />
      {!loaded && (
        <img alt='' hidden onLoad={() => setLoaded(true)} src={url} />
      )}
    </div>
  );
}

function ItemPreview({ grow, item }: { grow: boolean; item: LibraryItem }) {
  switch (item.kind) {
    case 'file':
      return <FilePreview item={item} />;
    case 'image':
      return <ImagePreview key={item.id} grow={grow} item={item} />;
    default:
      return assertNever(item.kind);
  }
}

function ArrowKeys({
  next,
  previous,
  viewer,
}: {
  next: (() => void) | undefined;
  previous: (() => void) | undefined;
  viewer: RefObject<HTMLDivElement | null>;
}) {
  const onKeyDown = useEffectEvent((event: KeyboardEvent) => {
    const { key, target } = event;

    if (
      event.altKey ||
      event.ctrlKey ||
      event.defaultPrevented ||
      event.metaKey ||
      event.shiftKey ||
      target instanceof HTMLMediaElement
    ) {
      return;
    }

    const layer =
      target instanceof Element
        ? target.closest('[role="dialog"], [role="menu"]')
        : null;

    if (layer && layer !== viewer.current) {
      return;
    }

    if (key === 'ArrowLeft') {
      previous?.();
    }

    if (key === 'ArrowRight') {
      next?.();
    }
  });

  useEffect(() => {
    window.addEventListener('keydown', onKeyDown);

    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  return null;
}

function ItemDetails({ item }: { item: LibraryItem }) {
  const covered = useLocation({
    select: ({ state }) => state.covered !== undefined,
  });

  return (
    <>
      {shortDate(item.createdAt)} · {formatBytes(item.size)} · From{' '}
      <Link
        className='text-foreground underline-offset-4 hover:underline'
        params={{ id: item.conversation.id }}
        replace={covered}
        to='/c/$id'
      >
        {conversationTitle(item.conversation.title)}
      </Link>
    </>
  );
}

export function Viewer({
  grow,
  hasMore,
  id,
  items,
  onClose,
  onLoadMore,
  onOpen,
}: {
  grow: boolean;
  hasMore: boolean;
  id: number;
  items: LibraryItem[];
  onClose: () => void;
  onLoadMore: () => Promise<LibraryItem[]>;
  onOpen: (id: number) => void;
}) {
  const phone = usePhone();
  const viewer = useRef<HTMLDivElement>(null);

  const index = items.findIndex((candidate) => candidate.id === id);

  const item = items[index];

  const images = items.filter(({ kind }) => kind === 'image');

  const reached = phone && images.at(-1)?.id === id ? items.length : undefined;

  const loadMore = useEffectEvent(() => {
    if (hasMore) {
      void onLoadMore();
    }
  });

  useEffect(() => {
    if (reached !== undefined) {
      loadMore();
    }
  }, [reached]);

  if (!item) {
    return null;
  }

  if (phone && item.kind === 'image') {
    return (
      <PictureScreen
        initial={images.indexOf(item)}
        onClose={onClose}
        onShow={(at) => {
          const shown = images[at];

          if (shown && shown.id !== id) {
            onOpen(shown.id);
          }
        }}
        pictures={images.map((image) => ({
          details: <ItemDetails item={image} />,
          download: libraryItemUrl(image.id, true),
          name: image.name,
          src: libraryItemUrl(image.id),
          thumbnail: libraryThumbnailUrl(image.id),
        }))}
      />
    );
  }

  const before = items[index - 1];
  const after = items[index + 1];

  const previous = before ? () => onOpen(before.id) : undefined;

  const advance = async () => {
    const loaded = await onLoadMore();
    const following = loaded[loaded.findIndex((other) => other.id === id) + 1];

    if (following) {
      onOpen(following.id);
    }
  };

  const next = (() => {
    if (after) {
      return () => onOpen(after.id);
    }

    if (hasMore) {
      return () => void advance();
    }

    return undefined;
  })();

  return (
    <Dialog onOpenChange={onClose} open>
      <DialogContent
        className='sm:max-w-3xl'
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          viewer.current?.focus();
        }}
        ref={viewer}
      >
        <ArrowKeys next={next} previous={previous} viewer={viewer} />
        <DialogHeader>
          <DialogTitle className='truncate pr-8'>{item.name}</DialogTitle>
          <DialogDescription>
            <ItemDetails item={item} />
          </DialogDescription>
        </DialogHeader>
        <ItemPreview grow={grow} item={item} />
        <DialogFooter className='sm:justify-between'>
          <div
            className={cn(
              'flex gap-1 pointer-coarse:gap-3',
              !previous && !next && 'invisible'
            )}
          >
            <IconButton
              disabled={!previous}
              label='Previous'
              onClick={previous}
              variant='ghost'
            >
              <ChevronLeft aria-hidden='true' />
            </IconButton>
            <IconButton
              disabled={!next}
              label='Next'
              onClick={next}
              variant='ghost'
            >
              <ChevronRight aria-hidden='true' />
            </IconButton>
          </div>
          <Button asChild>
            <a download={item.name} href={libraryItemUrl(item.id, true)}>
              <Download aria-hidden='true' />
              Download
            </a>
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
