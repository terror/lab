import {
  MoveTargets,
  dropdownParts,
  useMoveTargets,
} from '@/components/chats/chat-menu';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { IconButton } from '@/components/ui/icon-button';
import { type GroupedChat, useChatGroup } from '@/lib/data/chat-groups';
import { FolderInput, Pin, PinOff, Trash2, X } from 'lucide-react';
import {
  type MouseEvent,
  type ReactNode,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { flushSync } from 'react-dom';

export const CHAT_ROW = 'data-chat-row';

type Selection = {
  chosen: ReadonlyMap<number, GroupedChat> | undefined;
  list: (chat: GroupedChat) => void;
  start: (chat: GroupedChat) => void;
  toggle: (chat: GroupedChat, range: boolean) => void;
};

const SelectionContext = createContext<Selection | undefined>(undefined);

export function useSelectableChat(chat: GroupedChat & { owned: boolean }) {
  const selection = useContext(SelectionContext);
  const { id, owned } = chat;

  const choosing = owned && selection?.chosen !== undefined;

  useEffect(() => {
    if (owned) {
      selection?.list(chat);
    }
  }, [chat, owned, selection]);

  return {
    checked: selection?.chosen?.has(id) ?? false,
    choosing,
    onChoose: selection && owned ? () => selection.start(chat) : undefined,
    onToggle: (event: MouseEvent) => selection?.toggle(chat, event.shiftKey),
  };
}

function SelectionBar({
  chats,
  onClose,
  onLeft,
}: {
  chats: GroupedChat[];
  onClose: () => void;
  onLeft: (chats: GroupedChat[]) => void;
}) {
  const group = useChatGroup(onLeft);
  const moves = useMoveTargets(chats.map(({ projectId }) => projectId));

  const disabled = chats.length === 0 || group.pending;
  const pinned = chats.length > 0 && chats.every((chat) => chat.pinned);

  return (
    <div
      aria-label='Selected chats'
      className='flex min-h-12 items-center gap-0.5 pointer-coarse:gap-2'
      role='toolbar'
    >
      <IconButton label='Stop selecting' onClick={onClose} size='icon-sm'>
        <X aria-hidden='true' />
      </IconButton>
      <output className='min-w-0 flex-1 truncate px-1 text-sm font-medium'>
        {chats.length} selected
      </output>
      <IconButton
        disabled={disabled}
        label={pinned ? 'Unpin' : 'Pin'}
        onClick={() => group.pin({ chats, pinned: !pinned })}
        size='icon-sm'
      >
        {pinned ? <PinOff aria-hidden='true' /> : <Pin aria-hidden='true' />}
      </IconButton>
      {(moves.targets.length > 0 || moves.removable) && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <IconButton
              disabled={disabled}
              label='Move to project'
              size='icon-sm'
            >
              <FolderInput aria-hidden='true' />
            </IconButton>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align='end'
            className='max-h-80 overflow-y-auto'
            side='top'
          >
            <MoveTargets
              {...moves}
              onMove={(to) => group.move({ chats, to })}
              parts={dropdownParts}
            />
          </DropdownMenuContent>
        </DropdownMenu>
      )}
      <IconButton
        disabled={disabled}
        label='Delete'
        onClick={() => group.remove(chats)}
        size='icon-sm'
      >
        <Trash2 aria-hidden='true' />
      </IconButton>
    </div>
  );
}

function rowsIn(aside: HTMLElement | null) {
  return [...(aside?.querySelectorAll<HTMLElement>(`[${CHAT_ROW}]`) ?? [])];
}

function rowId(row: HTMLElement) {
  return Number(row.getAttribute(CHAT_ROW));
}

function focusRow(aside: HTMLElement | null, id: number | undefined) {
  rowsIn(aside)
    .find((row) => rowId(row) === id)
    ?.focus();
}

function idsBetween(
  aside: HTMLElement | null,
  from: number | undefined,
  to: number
) {
  const ids = rowsIn(aside)
    .filter((row) => row.role === 'checkbox')
    .map(rowId);

  const start = ids.indexOf(from ?? to);
  const end = ids.indexOf(to);

  return start === -1
    ? [to]
    : ids.slice(Math.min(start, end), Math.max(start, end) + 1);
}

export function ChatSelection({
  children,
  className,
  footer,
}: {
  children: ReactNode;
  className?: string;
  footer: ReactNode;
}) {
  const [chosen, setChosen] = useState<Selection['chosen']>();

  const aside = useRef<HTMLElement>(null);
  const last = useRef<number>(undefined);
  const listed = useRef(new Map<number, GroupedChat>());

  const choose = (chats: GroupedChat[]) =>
    setChosen(new Map(chats.map((chat) => [chat.id, chat])));

  const stop = useCallback(() => {
    flushSync(() => setChosen(undefined));
    focusRow(aside.current, last.current);
  }, []);

  const choosing = chosen !== undefined;

  useEffect(() => {
    if (!choosing) {
      return undefined;
    }

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented) {
        event.preventDefault();
        stop();
      }
    };

    document.addEventListener('keydown', onKeyDown);

    return () => document.removeEventListener('keydown', onKeyDown);
  }, [choosing, stop]);

  const selection = useMemo<Selection>(
    () => ({
      chosen,
      list: (chat) => {
        listed.current.set(chat.id, chat);
      },
      start: (chat) => {
        last.current = chat.id;
        flushSync(() => setChosen(new Map([[chat.id, chat]])));
        focusRow(aside.current, chat.id);
      },
      toggle: (chat, range) => {
        const next = new Map(chosen);

        const ids = range
          ? idsBetween(aside.current, last.current, chat.id)
          : [chat.id];

        for (const id of ids) {
          const each = listed.current.get(id);

          if (chosen?.has(chat.id)) {
            next.delete(id);
          } else if (each) {
            next.set(id, each);
          }
        }

        last.current = chat.id;
        setChosen(next);
      },
    }),
    [chosen]
  );

  return (
    <SelectionContext value={selection}>
      <aside className={className} ref={aside}>
        {children}
        {chosen ? (
          <SelectionBar
            chats={[...chosen.values()]}
            onClose={stop}
            onLeft={(failed) =>
              failed.length > 0 ? choose(failed) : setChosen(undefined)
            }
          />
        ) : (
          footer
        )}
      </aside>
    </SelectionContext>
  );
}
