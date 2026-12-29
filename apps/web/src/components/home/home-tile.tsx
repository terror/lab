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
import { fitKey } from './home-fit';
import type { Place } from './home-grid';
import { type Direction, HomeTileMenu } from './home-tile-menu';

export type Handle = 'bar' | 'corner';

type Size = Pick<Place, 'height' | 'width'>;

export function HomeTile({
  app,
  dragged,
  lifted,
  movesFor,
  onHeight,
  onMove,
  onPress,
  onSize,
  place,
  room,
  shielded,
  stacked,
  style,
}: {
  app: HomeApp;
  dragged: RefObject<boolean>;
  lifted: boolean;
  movesFor: () => readonly Direction[];
  onHeight: (place: string, height: number) => void;
  onMove: (direction: Direction) => void;
  onPress: (event: PointerEvent, handle: Handle) => void;
  onSize: (size: Size) => void;
  place: Size;
  room: number;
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
        'group absolute top-0 left-0 flex rounded-xl',
        lifted
          ? 'z-20 bg-background shadow-lg'
          : 'duration-base ease-out focus-within:z-10 hover:z-10 motion-safe:transition-all'
      )}
      style={style}
    >
      <div
        className={cn(
          'absolute -top-4 right-0 z-10 flex h-8 max-w-full items-center rounded-lg border bg-popover px-0.5 hover-reveal shadow-sm group-focus-within:opacity-100 group-hover:opacity-100',
          !stacked && 'cursor-grab touch-none select-none',
          lifted && 'cursor-grabbing'
        )}
        data-slot='home-tile-bar'
        onClickCapture={(event) => {
          if (dragged.current) {
            event.preventDefault();
            event.stopPropagation();
          }
        }}
        onPointerDown={(event) => onPress(event, 'bar')}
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
            place={place}
            stacked={stacked}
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
            onHeight={onHeight}
            place={fitKey(app)}
            reached={reached}
            title={title}
          />
        </div>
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
