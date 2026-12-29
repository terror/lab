import { AppMenu } from '@/components/artifacts/app-menu';
import {
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from '@/components/ui/dropdown-menu';
import { useArtifact } from '@/lib/data/artifacts';
import type { HomeApp } from '@/lib/data/home-apps';
import { Link } from '@tanstack/react-router';
import { Move, Scaling, SquareArrowOutUpRight } from 'lucide-react';

import type { Place } from './home-grid';

type Size = Pick<Place, 'height' | 'width'>;

const sizes: readonly (Size & { name: string })[] = [
  { height: 2, name: 'Small', width: 2 },
  { height: 3, name: 'Medium', width: 3 },
  { height: 3, name: 'Wide', width: 6 },
  { height: 6, name: 'Tall', width: 3 },
  { height: 6, name: 'Large', width: 6 },
];

export type Direction = 'down' | 'left' | 'right' | 'up';

const directions = {
  down: 'Down',
  left: 'Left',
  right: 'Right',
  up: 'Up',
} as const satisfies Record<Direction, string>;

function MoveItems({
  movesFor,
  onMove,
  stacked,
}: {
  movesFor: () => readonly Direction[];
  onMove: (direction: Direction) => void;
  stacked: boolean;
}) {
  const moves = movesFor();

  if (stacked) {
    return moves.map((direction) => (
      <DropdownMenuItem key={direction} onSelect={() => onMove(direction)}>
        <Move aria-hidden='true' />
        Move {directions[direction].toLowerCase()}
      </DropdownMenuItem>
    ));
  }

  return (
    moves.length > 0 && (
      <DropdownMenuSub>
        <DropdownMenuSubTrigger>
          <Move aria-hidden='true' />
          Move
        </DropdownMenuSubTrigger>
        <DropdownMenuSubContent>
          {moves.map((direction) => (
            <DropdownMenuItem
              key={direction}
              onSelect={() => onMove(direction)}
            >
              {directions[direction]}
            </DropdownMenuItem>
          ))}
        </DropdownMenuSubContent>
      </DropdownMenuSub>
    )
  );
}

export function HomeTileMenu({
  app,
  movesFor,
  onMove,
  onSize,
  place,
  stacked,
}: {
  app: HomeApp;
  movesFor: () => readonly Direction[];
  onMove: (direction: Direction) => void;
  onSize: (size: Size) => void;
  place: Size;
  stacked: boolean;
}) {
  const { artifactId, conversationId } = app;
  const artifact = useArtifact(conversationId, artifactId).data;

  return (
    <AppMenu
      app={app}
      guest={artifact?.guest}
      owned={artifact?.owned === true}
      size='icon-sm'
    >
      <DropdownMenuItem asChild>
        <Link
          params={{ artifactId, conversationId }}
          to='/apps/$conversationId/$artifactId'
        >
          <SquareArrowOutUpRight aria-hidden='true' />
          Open
        </Link>
      </DropdownMenuItem>
      <DropdownMenuSub>
        <DropdownMenuSubTrigger>
          <Scaling aria-hidden='true' />
          Size
        </DropdownMenuSubTrigger>
        <DropdownMenuSubContent>
          <DropdownMenuRadioGroup
            aria-label={`Size of ${app.title}`}
            value={
              sizes.find(
                ({ height, width }) =>
                  height === place.height && width === place.width
              )?.name
            }
          >
            {sizes.map(({ height, name, width }) => (
              <DropdownMenuRadioItem
                key={name}
                onSelect={() => onSize({ height, width })}
                value={name}
              >
                {name}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuSubContent>
      </DropdownMenuSub>
      <MoveItems movesFor={movesFor} onMove={onMove} stacked={stacked} />
      <DropdownMenuSeparator />
    </AppMenu>
  );
}
