import { Kbd } from '@/components/ui/kbd';
import { Listbox, ListboxOption } from '@/components/ui/listbox';
import { cn } from '@/lib/utils';
import { type KeyboardEvent, type ReactNode, useId, useState } from 'react';

export function useOptionMenu<T>({
  keyOf,
  onRun,
  options,
  typed,
}: {
  keyOf: (option: T) => string;
  onRun: (option: T) => void;
  options: readonly T[];
  typed: string;
}) {
  const id = useId();
  const [active, setActive] = useState(0);
  const [dismissed, setDismissed] = useState(false);
  const [last, setLast] = useState(typed);

  if (last !== typed) {
    setLast(typed);
    setActive(0);
    setDismissed(false);
  }

  const open = options.length > 0 && !dismissed;

  const current = Math.min(active, options.length - 1);

  const selected = options[current];

  const idOf = (option: T) => `${id}-${keyOf(option)}`;

  const run = (option: T) => {
    setActive(0);
    onRun(option);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    const keys: Record<string, () => void> = {
      ArrowDown: () => setActive((current + 1) % options.length),
      ArrowUp: () => setActive((current - 1 + options.length) % options.length),
      Enter: () => selected && run(selected),
      Escape: () => setDismissed(true),
      Tab: () => selected && run(selected),
    };

    const handle = keys[event.key];

    if (!open || !handle || event.shiftKey || event.nativeEvent.isComposing) {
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
      }
    : {};

  return { id, idOf, onKeyDown, open, options, run, selected, textbox };
}

export function OptionMenu<T>({
  children,
  label,
  menu: { id, idOf, open, options, run, selected },
  verb,
}: {
  children: (option: T) => ReactNode;
  label: string;
  menu: ReturnType<typeof useOptionMenu<T>>;
  verb: string;
}) {
  if (!open) {
    return null;
  }

  return (
    <div className='absolute inset-x-2 bottom-full mb-2 flex animate-in flex-col rounded-menu bg-popover p-1 text-popover-foreground shadow-md ring-1 ring-foreground/10 duration-base ease-out fade-in-0 zoom-in-95 slide-in-from-bottom-2'>
      <Listbox aria-label={label} className='flex flex-col' id={id}>
        {options.map((option) => (
          <ListboxOption
            key={idOf(option)}
            className={cn(
              'flex w-full items-center gap-2 rounded-sm px-1.5 py-1 text-left text-sm hover:bg-accent hover:text-accent-foreground',
              option === selected && 'bg-accent text-accent-foreground'
            )}
            id={idOf(option)}
            onClick={() => run(option)}
            onMouseDown={(event) => event.preventDefault()}
            selected={option === selected}
          >
            {children(option)}
          </ListboxOption>
        ))}
      </Listbox>
      <p className='flex gap-3 px-1.5 pt-1.5 pb-0.5 text-xs text-muted-foreground pointer-coarse:hidden'>
        <span className='flex items-center gap-1'>
          <Kbd>↑</Kbd>
          <Kbd>↓</Kbd>
          to choose
        </span>
        <span className='flex items-center gap-1'>
          <Kbd>↵</Kbd>
          {verb}
        </span>
        <span className='flex items-center gap-1'>
          <Kbd>esc</Kbd>
          to close
        </span>
      </p>
    </div>
  );
}
