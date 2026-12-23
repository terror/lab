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
import {
  conversationsQueryKey,
  deleteConversation,
  updateConversation,
} from '@/lib/data/conversations';
import { projectsQueryOptions, useProjects } from '@/lib/data/projects';
import { useUndoTrash } from '@/lib/data/trash';
import { undoToast } from '@/lib/data/undo';
import { useCurrentPath } from '@/lib/location';
import { cn } from '@/lib/utils';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import {
  Folder,
  FolderInput,
  FolderMinus,
  LogOut,
  Pencil,
  Pin,
  PinOff,
  Trash2,
  Users,
} from 'lucide-react';
import { useIsPresent } from 'motion/react';
import {
  type KeyboardEvent,
  type RefObject,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { toast } from 'sonner';

export function RenameInput({
  className,
  initial,
  onCancel,
  onSubmit,
}: {
  className?: string;
  initial: string;
  onCancel: () => void;
  onSubmit: (title: string) => void;
}) {
  const [value, setValue] = useState(initial);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    input.current?.focus();
    input.current?.select();
  }, []);

  const commit = () => {
    const title = value.trim();

    if (title && title !== initial) {
      onSubmit(title);
    } else {
      onCancel();
    }
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing) {
      return;
    }

    if (event.key === 'Enter') {
      event.preventDefault();
      commit();
    }

    if (event.key === 'Escape') {
      onCancel();
    }
  };

  return (
    <input
      aria-label='Chat title'
      className={cn(
        'w-full rounded-lg bg-sidebar-accent px-2 py-1.5 text-sm text-sidebar-accent-foreground outline-none',
        className
      )}
      onBlur={commit}
      onChange={(event) => setValue(event.target.value)}
      onKeyDown={onKeyDown}
      ref={input}
      value={value}
    />
  );
}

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

function MoveItems({
  onMove,
  parts: { Item, Separator, Sub, SubContent, SubTrigger },
  projectId,
}: {
  onMove: (projectId: number | null) => void;
  parts: MenuParts;
  projectId: number | null;
}) {
  const projects = useProjects();

  const targets =
    projects.data?.projects.filter((project) => project.id !== projectId) ?? [];

  if (targets.length === 0 && projectId === null) {
    return null;
  }

  return (
    <Sub>
      <SubTrigger>
        <FolderInput aria-hidden='true' />
        Move to project
      </SubTrigger>
      <SubContent className='max-h-80 overflow-y-auto'>
        {targets.map((project) => (
          <Item key={project.id} onSelect={() => onMove(project.id)}>
            <Folder aria-hidden='true' />
            <span className='truncate'>{project.name}</span>
          </Item>
        ))}
        {projectId !== null && (
          <>
            {targets.length > 0 && <Separator />}
            <Item onSelect={() => onMove(null)}>
              <FolderMinus aria-hidden='true' />
              Remove from project
            </Item>
          </>
        )}
      </SubContent>
    </Sub>
  );
}

export function ChatMenuItems({
  onDelete,
  onLeave,
  onMove,
  onPeople,
  onPin,
  onRename,
  parts,
  pinned,
  projectId,
}: {
  onDelete: () => void;
  onLeave?: () => void;
  onMove: (projectId: number | null) => void;
  onPeople?: () => void;
  onPin: () => void;
  onRename: () => void;
  parts: MenuParts;
  pinned: boolean;
  projectId: number | null;
}) {
  const { Item } = parts;

  const people = onPeople && (
    <Item onSelect={onPeople}>
      <Users aria-hidden='true' />
      People
    </Item>
  );

  if (onLeave) {
    return (
      <>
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
      {people}
      <MoveItems onMove={onMove} parts={parts} projectId={projectId} />
      <Item onSelect={onDelete} variant='destructive'>
        <Trash2 aria-hidden='true' />
        Delete
      </Item>
    </>
  );
}

export function useRenaming(trigger: RefObject<HTMLElement | null>) {
  const [editing, setEditing] = useState(false);
  const renaming = useRef(false);
  const restoring = useRef(false);

  useEffect(() => {
    if (!editing && restoring.current) {
      restoring.current = false;

      if (document.activeElement === document.body) {
        trigger.current?.focus();
      }
    }
  }, [editing, trigger]);

  return {
    editing,
    onCloseAutoFocus: (event: Event) => {
      if (renaming.current) {
        renaming.current = false;
        event.preventDefault();
        setEditing(true);
      }
    },
    start: () => {
      renaming.current = true;
    },
    stop: () => {
      restoring.current = true;
      setEditing(false);
    },
  };
}

type Landing = {
  closed: boolean;
  id: number;
  left: boolean;
  origin: HTMLElement;
  project: number | null;
  settled: boolean;
  target?: HTMLElement;
};

let landing: Landing | undefined;

function projectRow(id: number | null) {
  return document.querySelector<HTMLElement>(`[data-project-row="${id}"]`);
}

function settle() {
  if (!landing?.closed || !landing.left) {
    return false;
  }

  const target =
    landing.target ?? (landing.settled ? projectRow(landing.project) : null);

  if (!target && !landing.settled) {
    return false;
  }

  target?.focus();
  landing = undefined;

  return true;
}

function landed(id: number) {
  setTimeout(() => {
    if (landing?.id === id) {
      landing.settled = true;
      settle();
    }
  });
}

function arrive(id: number, target: HTMLElement | null | undefined) {
  if (target && landing?.id === id && landing.origin !== target) {
    landing.target = target;
    settle();
  }
}

function leave(origin: HTMLElement | null | undefined) {
  if (landing && landing.origin === origin) {
    landing.left = true;
    settle();
  }
}

function close(event: Event, id: number) {
  const current = landing;

  if (!current || current.id !== id || current.closed) {
    return;
  }

  current.closed = true;

  if (settle()) {
    event.preventDefault();
  }

  const abort = new AbortController();

  const forget = () => {
    abort.abort();

    if (landing === current) {
      landing = undefined;
    }
  };

  for (const type of ['keydown', 'pointerdown']) {
    document.addEventListener(type, forget, {
      capture: true,
      signal: abort.signal,
    });
  }
}

export function useChatActions(
  chat: { id: number; pinned: boolean; projectId: number | null },
  trigger?: RefObject<HTMLElement | null>
) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const currentPath = useCurrentPath();
  const present = useIsPresent();

  useLayoutEffect(() => {
    arrive(chat.id, trigger?.current);
  }, [chat.id, trigger]);

  useLayoutEffect(() => {
    if (!present) {
      leave(trigger?.current);
    }
  }, [present, trigger]);

  useLayoutEffect(() => {
    const origin = trigger?.current;

    return () => leave(origin);
  }, [trigger]);

  const land = (project: number | null) => {
    if (trigger?.current) {
      landing = {
        closed: false,
        id: chat.id,
        left: false,
        origin: trigger.current,
        project,
        settled: false,
      };
    }
  };

  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: conversationsQueryKey });

  const update = useMutation({
    mutationFn: (change: Parameters<typeof updateConversation>[1]) =>
      updateConversation(chat.id, change),
    onSettled: async () => {
      await refresh();
      landed(chat.id);
    },
    scope: { id: `chat:${chat.id}` },
  });

  const pinned =
    update.isPending && update.variables.pinned !== undefined
      ? update.variables.pinned
      : chat.pinned;

  const move = useMutation({
    mutationFn: ({ to }: { from: number | null; to: number | null }) =>
      updateConversation(chat.id, { projectId: to }),
    onSettled: async () => {
      await refresh();
      landed(chat.id);
      await queryClient.invalidateQueries({
        queryKey: projectsQueryOptions.queryKey,
      });
    },
    onSuccess: (_, { from, to }) => {
      const name = queryClient
        .getQueryData(projectsQueryOptions.queryKey)
        ?.projects.find((project) => project.id === to)?.name;

      toast(name ? `Moved to ${name}.` : 'Removed from project.', {
        action: {
          label: 'Undo',
          onClick: () => move.mutate({ from: to, to: from }),
        },
      });
    },
  });

  const undo = useUndoTrash();

  const remove = useMutation({
    mutationFn: () => deleteConversation(chat.id),
    onSuccess: async () => {
      const viewing = currentPath() === `/c/${chat.id}`;

      undoToast('Chat moved to Trash.', () =>
        undo({ id: chat.id, kind: 'conversation' }, async () => {
          if (viewing) {
            await navigate({ params: { id: chat.id }, to: '/c/$id' });
          }
        })
      );

      if (viewing) {
        await navigate({ to: '/' });
      }

      await refresh();
    },
  });

  return {
    closed: (event: Event) => close(event, chat.id),
    menu: {
      onDelete: () => remove.mutate(),
      onMove: (projectId: number | null) => {
        land(projectId);
        move.mutate({ from: chat.projectId, to: projectId });
      },
      onPin: () => {
        land(chat.projectId);
        update.mutate({ pinned: !pinned });
      },
      pinned,
      projectId: chat.projectId,
    },
    rename: (title: string) => update.mutate({ title }),
  };
}
