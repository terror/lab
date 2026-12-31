import { composing } from '@/lib/composing';
import { cn } from '@/lib/utils';
import { CHAT_TITLE_LENGTH } from '@lab/protocol/lengths';
import {
  type KeyboardEvent,
  type RefObject,
  useEffect,
  useRef,
  useState,
} from 'react';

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
  const [original] = useState(initial);
  const [value, setValue] = useState(initial);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    input.current?.focus();
    input.current?.select();
  }, []);

  const commit = () => {
    const title = value.trim();

    if (title && title !== original) {
      onSubmit(title);
    } else {
      onCancel();
    }
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (composing(event)) {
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
      data-keeps-escape
      maxLength={CHAT_TITLE_LENGTH}
      onBlur={commit}
      onChange={(event) => setValue(event.target.value)}
      onKeyDown={onKeyDown}
      ref={input}
      value={value}
    />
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
