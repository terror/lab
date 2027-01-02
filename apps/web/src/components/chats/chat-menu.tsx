import {
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
} from '@/components/ui/context-menu';
import {
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from '@/components/ui/dropdown-menu';
import { useProjects } from '@/lib/data/projects';
import {
  Folder,
  FolderInput,
  FolderMinus,
  GitFork,
  ListChecks,
  LogOut,
  Pencil,
  Pin,
  PinOff,
  ScrollText,
  Search,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';

export const dropdownParts = {
  Item: DropdownMenuItem,
  Separator: DropdownMenuSeparator,
  Sub: DropdownMenuSub,
  SubContent: DropdownMenuSubContent,
  SubTrigger: DropdownMenuSubTrigger,
};

export const contextParts = {
  Item: ContextMenuItem,
  Separator: ContextMenuSeparator,
  Sub: ContextMenuSub,
  SubContent: ContextMenuSubContent,
  SubTrigger: ContextMenuSubTrigger,
};

type MenuParts = typeof dropdownParts | typeof contextParts;

export function useMoveTargets(from: readonly (number | null)[]) {
  const projects = useProjects();

  const [only] = new Set(from).size === 1 ? from : [];

  return {
    removable: from.some((projectId) => projectId !== null),
    targets:
      projects.data?.projects.filter((project) => project.id !== only) ?? [],
  };
}

export function MoveTargets({
  onMove,
  parts: { Item, Separator },
  removable,
  targets,
}: ReturnType<typeof useMoveTargets> & {
  onMove: (projectId: number | null) => void;
  parts: MenuParts;
}) {
  return (
    <>
      {targets.map((project) => (
        <Item key={project.id} onSelect={() => onMove(project.id)}>
          <Folder aria-hidden='true' />
          <span className='truncate'>{project.name}</span>
        </Item>
      ))}
      {removable && (
        <>
          {targets.length > 0 && <Separator />}
          <Item onSelect={() => onMove(null)}>
            <FolderMinus aria-hidden='true' />
            Remove from project
          </Item>
        </>
      )}
    </>
  );
}

function MoveItems({
  onMove,
  parts,
  projectId,
}: {
  onMove: (projectId: number | null) => void;
  parts: MenuParts;
  projectId: number | null;
}) {
  const { Sub, SubContent, SubTrigger } = parts;

  const moves = useMoveTargets([projectId]);

  if (moves.targets.length === 0 && !moves.removable) {
    return null;
  }

  return (
    <Sub>
      <SubTrigger>
        <FolderInput aria-hidden='true' />
        Move to project
      </SubTrigger>
      <SubContent className='max-h-80 overflow-y-auto'>
        <MoveTargets {...moves} onMove={onMove} parts={parts} />
      </SubContent>
    </Sub>
  );
}

export function ChatMenuItems({
  onChoose,
  onDelete,
  onFind,
  onFork,
  onLeave,
  onMove,
  onPeople,
  onPin,
  onRename,
  onShare,
  onTrace,
  parts,
  pinned,
  projectId,
  temporary = false,
}: {
  onChoose?: () => void;
  onDelete: () => void;
  onFind?: () => void;
  onFork?: () => void;
  onLeave?: () => void;
  onMove: (projectId: number | null) => void;
  onPeople?: () => void;
  onPin: () => void;
  onRename: () => void;
  onShare?: () => void;
  onTrace?: () => void;
  parts: MenuParts;
  pinned: boolean;
  projectId: number | null;
  temporary?: boolean;
}) {
  const { Item } = parts;

  const find = onFind && (
    <Item onSelect={onFind}>
      <Search aria-hidden='true' />
      Find in this chat
    </Item>
  );

  const people = onPeople && (
    <Item onSelect={onPeople}>
      <Users aria-hidden='true' />
      People
    </Item>
  );

  const trace = onTrace && (
    <Item onSelect={onTrace}>
      <ScrollText aria-hidden='true' />
      View trace
    </Item>
  );

  const remove = (
    <Item onSelect={onDelete} variant='destructive'>
      <Trash2 aria-hidden='true' />
      Delete
    </Item>
  );

  if (temporary) {
    return (
      <>
        {find}
        {trace}
        {remove}
      </>
    );
  }

  if (onLeave) {
    return (
      <>
        {find}
        {people}
        <Item onSelect={onLeave} variant='destructive'>
          <LogOut aria-hidden='true' />
          Leave chat
        </Item>
      </>
    );
  }

  return (
    <>
      <Item onSelect={onPin}>
        {pinned ? <PinOff aria-hidden='true' /> : <Pin aria-hidden='true' />}
        {pinned ? 'Unpin' : 'Pin'}
      </Item>
      <Item onSelect={onRename}>
        <Pencil aria-hidden='true' />
        Rename
      </Item>
      {find}
      {people}
      {onShare && (
        <Item onSelect={onShare}>
          <UserPlus aria-hidden='true' />
          Share
        </Item>
      )}
      {onFork && (
        <Item onSelect={onFork}>
          <GitFork aria-hidden='true' />
          Fork chat
        </Item>
      )}
      <MoveItems onMove={onMove} parts={parts} projectId={projectId} />
      {trace}
      {onChoose && (
        <Item onSelect={onChoose}>
          <ListChecks aria-hidden='true' />
          Select chats
        </Item>
      )}
      {remove}
    </>
  );
}
