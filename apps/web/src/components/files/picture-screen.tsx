import { Button } from '@/components/ui/button';
import { PanZoom } from '@/components/ui/pan-zoom';
import { useReturnFocus } from '@/components/ui/return-focus';
import { watchSwipeAway } from '@/components/ui/swipe-away';
import { cn } from '@/lib/utils';
import { Download, X } from 'lucide-react';
import { Dialog } from 'radix-ui';
import {
  type ReactNode,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';

const CLOSE_PX = 120;

export type Picture = {
  details?: ReactNode;
  download?: string;
  name: string;
  src: string;
  thumbnail?: string;
};

type Shown = {
  initial: number;
  onClose: () => void;
  onShow?: (index: number) => void;
  pictures: readonly Picture[];
};

function PictureView({ name, src, thumbnail }: Picture) {
  const [size, setSize] = useState<{ height: number; width: number }>();

  if (size) {
    return (
      <PanZoom bare className='size-full' content={size} fill label={name}>
        <img alt={name} className='size-full' draggable={false} src={src} />
      </PanZoom>
    );
  }

  return (
    <>
      <img
        alt={name}
        className='size-full object-contain'
        src={thumbnail ?? src}
      />
      <img
        alt=''
        hidden
        onLoad={({ currentTarget: { naturalHeight, naturalWidth } }) => {
          if (naturalHeight > 0 && naturalWidth > 0) {
            setSize({ height: naturalHeight, width: naturalWidth });
          }
        }}
        src={src}
      />
    </>
  );
}

function Slide({
  children,
  onShow,
}: {
  children: ReactNode;
  onShow: () => void;
}) {
  const slide = useRef<HTMLLIElement>(null);

  const show = useEffectEvent(onShow);

  useEffect(() => {
    if (!slide.current) {
      return undefined;
    }

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) {
          show();
        }
      },
      { root: slide.current.parentElement, threshold: 0.6 }
    );

    observer.observe(slide.current);

    return () => observer.disconnect();
  }, []);

  return (
    <li ref={slide} className='size-full shrink-0 snap-center snap-always'>
      {children}
    </li>
  );
}

function Pictures({ initial, onClose, onShow, pictures }: Shown) {
  const track = useRef<HTMLUListElement>(null);
  const backdrop = useRef<HTMLDivElement>(null);
  const [first] = useState(initial);
  const [index, setIndex] = useState(initial);

  const close = useEffectEvent(onClose);

  useLayoutEffect(() => {
    if (track.current) {
      track.current.scrollLeft = first * track.current.clientWidth;
    }
  }, [first]);

  useEffect(
    () =>
      watchSwipeAway(
        { content: track, overlay: backdrop },
        'bottom',
        () => close(),
        CLOSE_PX
      ),
    []
  );

  const { details, download, name, src } = pictures[index] ?? {};

  return (
    <>
      <div ref={backdrop} className='absolute inset-0 bg-background' />
      <ul
        ref={track}
        className='absolute inset-0 no-scrollbar flex snap-x snap-mandatory overflow-x-auto overflow-y-hidden overscroll-contain transition-transform duration-slow ease-out motion-reduce:transition-none'
      >
        {pictures.map((picture, at) => (
          <Slide
            key={at}
            onShow={() => {
              setIndex(at);
              onShow?.(at);
            }}
          >
            {Math.abs(at - index) <= 1 && <PictureView {...picture} />}
          </Slide>
        ))}
      </ul>
      <header className='absolute inset-x-0 top-0 bg-linear-to-b from-background/80 to-transparent pt-safe'>
        <div className='flex items-center gap-2 p-2'>
          <Dialog.Close asChild>
            <Button aria-label='Close' size='icon' variant='ghost'>
              <X aria-hidden='true' />
            </Button>
          </Dialog.Close>
          <Dialog.Title className='min-w-0 flex-1 truncate text-center text-sm font-medium'>
            {name}
          </Dialog.Title>
          <Button asChild size='icon' variant='ghost'>
            <a aria-label='Download' download={name} href={download ?? src}>
              <Download aria-hidden='true' />
            </a>
          </Button>
        </div>
      </header>
      <Dialog.Description
        asChild
        className={cn(
          'absolute inset-x-0 bottom-0 bg-linear-to-t from-background/80 to-transparent px-4 pt-8 pb-safe-4 text-center text-sm text-muted-foreground',
          !details && 'sr-only'
        )}
      >
        <div>{details ?? 'Full size view of the image'}</div>
      </Dialog.Description>
    </>
  );
}

export function PictureScreen(props: Shown) {
  const returnFocus = useReturnFocus({});

  return (
    <Dialog.Root onOpenChange={(open) => !open && props.onClose()} open>
      <Dialog.Portal>
        <Dialog.Content
          className='dark fixed inset-0 z-50 animate-in overflow-hidden text-foreground duration-base ease-out fade-in-0 outline-none zoom-in-95'
          {...returnFocus}
        >
          <Pictures {...props} />
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
