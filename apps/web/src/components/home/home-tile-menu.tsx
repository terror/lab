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

import type { NamedSize } from './home-fit';
import type { Direction, Size } from './home-layout';

const directions = {
  down: 'Down',
  left: 'Left',
  right: 'Right',
  up: 'Up',
} as const satisfies Record<Direction, string>;

function MoveItems({
  movesFor,
  onMove,
  phone,
}: {
  movesFor: () => readonly Direction[];
  onMove: (direction: Direction) => void;
  phone: boolean;
}) {
  const moves = movesFor();

  if (phone) {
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

function isNear(a: Size, b: Size) {
  return Math.abs(a.height - b.height) <= 8 && Math.abs(a.width - b.width) <= 8;
}

export function HomeTileMenu({
  app,
  movesFor,
  onMove,
  onSize,
  phone,
  size,
  sizes,
}: {
  app: HomeApp;
  movesFor: () => readonly Direction[];
  onMove: (direction: Direction) => void;
  onSize: (size: Size) => void;
  phone: boolean;
  size: Size;
  sizes: readonly NamedSize[];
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
            value={sizes.find((option) => isNear(option, size))?.name}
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
      <MoveItems movesFor={movesFor} onMove={onMove} phone={phone} />
      <DropdownMenuSeparator />
    </AppMenu>
  );
}
