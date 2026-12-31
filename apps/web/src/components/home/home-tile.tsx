import type { Grab } from '@/components/artifacts/frame-port';
import { Sigil } from '@/components/ui/sigil';
import { type HomeApp, homeKey } from '@/lib/data/home-apps';
import { spring } from '@/lib/feel/motion';
import { useReached } from '@/lib/in-view';
import { cn } from '@/lib/utils';
import { Link } from '@tanstack/react-router';
import { m } from 'motion/react';
import { type PointerEvent, type RefObject, useState } from 'react';

import { HomeApp as LiveApp } from './home-app';
import { type NamedSize, fitKey } from './home-fit';
import type { Direction, Edge, Rect, Size } from './home-layout';
import { HomeTileMenu } from './home-tile-menu';

const edges: readonly { className: string; edge: Edge }[] = [
  {
    className: 'inset-x-3 -top-1.5 h-3 cursor-ns-resize',
    edge: { x: 0, y: -1 },
  },
  {
    className: 'inset-x-3 -bottom-1.5 h-3 cursor-ns-resize',
    edge: { x: 0, y: 1 },
  },
  {
    className: 'inset-y-3 -left-1.5 w-3 cursor-ew-resize',
    edge: { x: -1, y: 0 },
  },
  {
    className: 'inset-y-3 -right-1.5 w-3 cursor-ew-resize',
    edge: { x: 1, y: 0 },
  },
  {
    className: '-top-1.5 -left-1.5 size-4 cursor-nwse-resize',
    edge: { x: -1, y: -1 },
  },
  {
    className: '-top-1.5 -right-1.5 size-4 cursor-nesw-resize',
    edge: { x: 1, y: -1 },
  },
  {
    className: '-bottom-1.5 -left-1.5 size-4 cursor-nesw-resize',
    edge: { x: -1, y: 1 },
  },
];

const TOUCH_HIDDEN =
  'pointer-coarse:pointer-events-none pointer-coarse:opacity-0';

function scaleFor(lifted: boolean, arranging: boolean) {
  if (lifted) {
    return 1.03;
  }

  return arranging ? 0.97 : 1;
}

export function HomeTile({
  app,
  arranging,
  dragged,
  lifted,
  grabber,
  movesFor,
  onHeight,
  onMove,
  onPress,
  onSize,
  phone,
  rect: { height, width, x, y },
  room,
  shielded,
  sizes,
}: {
  app: HomeApp;
  arranging: boolean;
  dragged: RefObject<string | undefined>;
  lifted: boolean;
  movesFor: () => readonly Direction[];
  grabber: RefObject<(place: string, grab: Grab) => void>;
  onHeight: (place: string, height: number) => void;
  onMove: (direction: Direction) => void;
  onPress: (event: PointerEvent, edge?: Edge) => void;
  onSize: (size: Size) => void;
  phone: boolean;
  rect: Rect;
  room: number;
  shielded: boolean;
  sizes: readonly NamedSize[];
}) {
  const { artifactId, conversationId, title } = app;

  const [tile, setTile] = useState<HTMLElement | null>(null);
  const reached = useReached(tile);

  return (
    <m.li
      ref={setTile}
      animate={{ height, scale: scaleFor(lifted, arranging), width, x, y }}
      className={cn(
        'group absolute top-0 left-0 flex rounded-xl',
        lifted ? 'z-20 bg-background shadow-lg' : 'focus-within:z-10 hover:z-10'
      )}
      data-slot='home-tile'
      initial={false}
      transition={
        lifted ? { duration: 0, scale: spring.lively } : spring.lively
      }
    >
      <div
        className={cn(
          'absolute -top-4 right-0 z-10 flex h-8 max-w-full items-center rounded-lg border bg-popover px-0.5 hover-reveal shadow-sm group-hover:opacity-100',
          'touch-none select-none',
          lifted ? 'cursor-grabbing' : 'cursor-grab',
          !arranging && TOUCH_HIDDEN
        )}
        data-slot='home-tile-bar'
        onClickCapture={(event) => {
          if (dragged.current !== undefined) {
            event.preventDefault();
            event.stopPropagation();
          }
        }}
        onPointerDown={(event) => onPress(event)}
      >
        <Link
          className='flex min-w-0 items-center gap-2 rounded-md px-2 py-1 text-sm font-medium focus-ring-inset pointer-coarse:hidden'
          draggable={false}
          params={{ artifactId, conversationId }}
          to='/apps/$conversationId/$artifactId'
        >
          <Sigil kind='app' seed={homeKey(app)} />
          <span className='truncate'>{title}</span>
        </Link>
        {reached && (
          <HomeTileMenu
            app={app}
            movesFor={movesFor}
            onMove={onMove}
            onSize={onSize}
            phone={phone}
            size={{ height: room, width }}
            sizes={sizes}
          />
        )}
      </div>
      <div
        className={cn(
          'min-w-0 flex-1 overflow-hidden rounded-xl',
          shielded && 'pointer-events-none'
        )}
      >
        <div className='flex' style={{ height: room }}>
          <LiveApp
            artifactId={artifactId}
            conversationId={conversationId}
            grabber={grabber}
            onHeight={onHeight}
            place={fitKey(app)}
            reached={reached}
            title={title}
          />
        </div>
      </div>
      {arranging && (
        <div
          aria-hidden='true'
          className='absolute inset-0 cursor-grab touch-none rounded-xl bg-background/20 ring-1 ring-border'
          data-slot='home-tile-cover'
          onPointerDown={(event) => onPress(event)}
        />
      )}
      {edges.map(({ className, edge }) => (
        <div
          key={`${edge.x} ${edge.y}`}
          aria-hidden='true'
          className={cn('absolute touch-none pointer-coarse:hidden', className)}
          onPointerDown={(event) => onPress(event, edge)}
        />
      ))}
      <div
        aria-hidden='true'
        className={cn(
          'absolute -right-1.5 -bottom-1.5 size-6 cursor-nwse-resize touch-none hover-reveal group-hover:opacity-100 after:absolute after:right-0 after:bottom-0 after:size-4 after:rounded-br-xl after:border-r-3 after:border-b-3 after:border-foreground/40 pointer-coarse:size-10',
          lifted && 'after:border-foreground/70',
          !arranging && TOUCH_HIDDEN
        )}
        data-slot='home-tile-corner'
        onPointerDown={(event) => onPress(event, { x: 1, y: 1 })}
      />
    </m.li>
  );
}
