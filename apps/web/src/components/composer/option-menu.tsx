import type { Room } from '@/components/composer/caret';
import type { Group } from '@/components/composer/typed-menu';
import { Listbox, ListboxOption } from '@/components/ui/listbox';
import { cn } from '@/lib/utils';
import { CornerDownLeft } from 'lucide-react';
import {
  type KeyboardEvent,
  type ReactNode,
  useEffect,
  useId,
  useState,
} from 'react';

export function useOptionMenu<T>({
  at,
  draft,
  first = 0,
  groups,
  keyOf,
  note,
  onRun,
  query,
  sure = true,
}: {
  at: number | undefined;
  draft: string;
  first?: number;
  groups: readonly Group<T>[];
  keyOf: (option: T) => string;
  note?: string;
  onRun: (option: T) => void;
  query: string;
  sure?: boolean;
}) {
  const id = useId();
  const typed = `${at}:${query}`;
  const [active, setActive] = useState<number>();
  const [dismissed, setDismissed] = useState<{ at: number; key?: string }>();
  const [last, setLast] = useState(typed);

  if (last !== typed) {
    setLast(typed);
    setActive(undefined);
  }

  if (dismissed && draft[dismissed.at] !== dismissed.key) {
    setDismissed(undefined);
  }

  const options = groups.flatMap((group) => group.options);

  const open =
    at !== undefined &&
    dismissed?.at !== at &&
    (options.length > 0 || note !== undefined);

  const current = Math.min(active ?? (sure ? first : -1), options.length - 1);

  const selected = options[current];

  const idOf = (option: T) => `${id}-${keyOf(option)}`;

  const run = (option: T) => {
    setActive(undefined);
    onRun(option);
  };

  const move = (next: number) =>
    setActive((next + options.length) % options.length);

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    const { altKey, ctrlKey, key, metaKey, nativeEvent, shiftKey } = event;

    if (
      !open ||
      altKey ||
      ctrlKey ||
      metaKey ||
      shiftKey ||
      nativeEvent.isComposing
    ) {
      return false;
    }

    const choose = selected && (() => run(selected));

    const keys: Record<string, (() => void) | undefined> = {
      ArrowDown: () => move(current + 1),
      ArrowUp: () => move(Math.max(current, 0) - 1),
      Enter: choose,
      Escape: () => setDismissed({ at, key: draft[at] }),
      Tab: choose,
    };

    const handle = keys[key];

    if (!handle || (options.length === 0 && key !== 'Escape')) {
      return false;
    }

    event.preventDefault();
    handle();

    return true;
  };

  const textbox = open
    ? {
        'aria-activedescendant': selected && idOf(selected),
        'aria-autocomplete': 'list' as const,
        'aria-controls': id,
        'data-keeps-escape': true,
      }
    : {};

  return {
    groups,
    id,
    idOf,
    note,
    onHover: (option: T) => setActive(options.indexOf(option)),
    onKeyDown,
    open,
    run,
    selected,
    textbox,
  };
}

export function OptionMenu<T>({
  children,
  label,
  menu: { groups, id, idOf, note, onHover, open, run, selected },
  room,
}: {
  children: (option: T) => ReactNode;
  label: string;
  menu: ReturnType<typeof useOptionMenu<T>>;
  room: Room | undefined;
}) {
  const shown = open && selected ? idOf(selected) : undefined;

  useEffect(() => {
    if (shown !== undefined) {
      document.getElementById(shown)?.scrollIntoView({ block: 'nearest' });
    }
  }, [shown]);

  if (!open || !room) {
    return null;
  }

  return (
    <div
      className={cn(
        'absolute -inset-x-px z-20 animate-in overflow-y-auto overscroll-contain border bg-card p-1.5 shadow-sm duration-fast ease-out fade-in-0',
        room.below ? 'top-full rounded-b-3xl' : 'bottom-full rounded-t-3xl'
      )}
      data-slot='option-menu'
      style={{ maxHeight: room.height }}
    >
      {groups.length === 0 && (
        <output className='block px-2.5 py-1.5 text-sm text-muted-foreground'>
          {note}
        </output>
      )}
      <Listbox
        aria-label={label}
        className='flex flex-col'
        hidden={groups.length === 0}
        id={id}
      >
        {groups.map((group) => (
          <fieldset
            key={group.label}
            aria-label={group.label}
            className='min-w-0'
          >
            <p
              aria-hidden='true'
              className='px-2.5 pt-2 pb-1 text-xs font-medium text-muted-foreground'
            >
              {group.label}
            </p>
            {group.options.map((option) => (
              <ListboxOption
                key={idOf(option)}
                className={cn(
                  'flex min-h-8 w-full items-center gap-2.5 rounded-lg px-2.5 py-1 text-left text-sm pointer-coarse:min-h-12',
                  option === selected && 'bg-accent text-accent-foreground'
                )}
                id={idOf(option)}
                onClick={() => run(option)}
                onMouseDown={(event) => event.preventDefault()}
                onMouseMove={() => option !== selected && onHover(option)}
                selected={option === selected}
              >
                {children(option)}
                {option === selected && (
                  <CornerDownLeft
                    aria-hidden='true'
                    className='ml-auto size-3.5 shrink-0 text-muted-foreground pointer-coarse:hidden'
                  />
                )}
              </ListboxOption>
            ))}
          </fieldset>
        ))}
      </Listbox>
    </div>
  );
}
