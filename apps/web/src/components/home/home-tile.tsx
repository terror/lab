import { Sigil } from '@/components/ui/sigil';
import { type HomeApp, homeKey } from '@/lib/data/home-apps';
import { useReached } from '@/lib/in-view';
import { cn } from '@/lib/utils';
import { Link } from '@tanstack/react-router';
import {
  type CSSProperties,
  type PointerEvent,
  type RefObject,
  useState,
} from 'react';

import { HomeApp as LiveApp } from './home-app';
import type { Place } from './home-grid';
import { type Direction, HomeTileMenu } from './home-tile-menu';

export type Handle = 'corner' | 'header';

type Size = Pick<Place, 'height' | 'width'>;

export function HomeTile({
  app,
  dragged,
  lifted,
  movesFor,
  onMove,
  onPress,
  onSize,
  place,
  shielded,
  stacked,
  style,
}: {
  app: HomeApp;
  dragged: RefObject<boolean>;
  lifted: boolean;
  movesFor: () => readonly Direction[];
  onMove: (direction: Direction) => void;
  onPress: (event: PointerEvent, handle: Handle) => void;
  onSize: (size: Size) => void;
  place: Size;
  shielded: boolean;
  stacked: boolean;
  style: CSSProperties;
}) {
  const { artifactId, conversationId, title } = app;

  const [tile, setTile] = useState<HTMLElement | null>(null);
  const reached = useReached(tile);

  return (
    <li
      ref={setTile}
      className={cn(
        'group absolute top-0 left-0 flex flex-col overflow-hidden rounded-xl border bg-background',
        lifted
          ? 'z-20 shadow-lg'
          : 'duration-base ease-out motion-safe:transition-all'
      )}
      style={style}
    >
      <div
        className={cn(
          'flex h-10 shrink-0 items-center gap-1 pr-1.5',
          !stacked && 'cursor-grab touch-none select-none',
          lifted && 'cursor-grabbing'
        )}
        data-slot='home-tile-header'
        onClickCapture={(event) => {
          if (dragged.current) {
            event.preventDefault();
            event.stopPropagation();
          }
        }}
        onPointerDown={(event) => onPress(event, 'header')}
      >
        <Link
          className='flex min-w-0 items-center gap-2 rounded-md px-3 py-1 text-sm font-medium focus-ring-inset'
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
            className='ml-auto hover-reveal group-focus-within:opacity-100 group-hover:opacity-100'
            movesFor={movesFor}
            onMove={onMove}
            onSize={onSize}
            place={place}
            stacked={stacked}
          />
        )}
      </div>
      <div
        className={cn('flex min-h-0 flex-1', shielded && 'pointer-events-none')}
      >
        <LiveApp
          artifactId={artifactId}
          conversationId={conversationId}
          reached={reached}
          title={title}
        />
      </div>
      {!stacked && (
        <div
          aria-hidden='true'
          className='absolute right-0 bottom-0 size-5 cursor-nwse-resize touch-none hover-reveal group-hover:opacity-100 after:absolute after:right-1.5 after:bottom-1.5 after:size-2 after:rounded-br-sm after:border-r-2 after:border-b-2 after:border-foreground/40 pointer-coarse:size-8'
          data-slot='home-tile-corner'
          onPointerDown={(event) => onPress(event, 'corner')}
        />
      )}
    </li>
  );
}
