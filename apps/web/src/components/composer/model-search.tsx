import type { Picker } from '@/components/composer/model-menu';
import { cn } from '@/lib/utils';
import { Search } from 'lucide-react';
import type { KeyboardEvent } from 'react';

function onSearchKeyDown(event: KeyboardEvent<HTMLInputElement>) {
  if (event.key === 'ArrowDown') {
    event.preventDefault();

    event.currentTarget
      .closest('[role=menu]')
      ?.querySelector<HTMLElement>('[role^=menuitem]')
      ?.focus();

    return;
  }

  if (event.key !== 'Escape' && event.key !== 'Tab') {
    event.stopPropagation();
  }
}

function editsText(event: KeyboardEvent, searching: boolean) {
  if (event.altKey || event.ctrlKey || event.metaKey) {
    return false;
  }

  if (event.key === ' ') {
    return searching;
  }

  return event.key.length === 1 || event.key === 'Backspace';
}

export function keepTyping(
  event: KeyboardEvent<HTMLElement>,
  searching: boolean
) {
  const { currentTarget, target } = event;

  if (
    target instanceof HTMLInputElement ||
    !(target instanceof Node) ||
    !currentTarget.contains(target) ||
    !editsText(event, searching)
  ) {
    return;
  }

  event.stopPropagation();
  currentTarget.querySelector('input')?.focus();
}

function focusOnMount(element: HTMLInputElement | null) {
  element?.focus();
}

export function SearchField({
  className,
  focus = false,
  menu,
}: {
  className?: string;
  focus?: boolean;
  menu: Picker['menu'];
}) {
  return (
    <div
      className={cn(
        'flex items-center gap-2 border-b bg-popover px-3',
        className
      )}
    >
      <Search
        aria-hidden='true'
        className='size-4 shrink-0 text-muted-foreground'
      />
      <input
        aria-label='Search models'
        className='h-10 w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground'
        onChange={(event) => menu.setSearch(event.target.value)}
        onKeyDown={onSearchKeyDown}
        placeholder={`Search ${menu.options.length} models`}
        ref={focus ? focusOnMount : undefined}
        value={menu.search}
      />
    </div>
  );
}

export function Notes({ menu }: { menu: Picker['menu'] }) {
  if (menu.searching && menu.sections.length === 0) {
    return (
      <p className='px-2 py-6 text-center text-sm text-muted-foreground'>
        No matches
      </p>
    );
  }

  if (menu.empty) {
    return (
      <p className='px-2 py-3 text-xs text-muted-foreground'>
        Search to find any model, and star the ones you use most.
      </p>
    );
  }

  return null;
}
