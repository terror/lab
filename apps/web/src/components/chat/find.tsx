import { rowAt } from '@/components/chat/shown-rows';
import type { useTranscript } from '@/components/chat/transcript-state';
import { IconButton } from '@/components/ui/icon-button';
import { Input } from '@/components/ui/input';
import { useMessageScroller } from '@/components/ui/message-scroller';
import {
  clearMarks,
  entryRanges,
  foundPattern,
  markRanges,
  rowElement,
} from '@/lib/chat/found-text';
import { onCommand } from '@/lib/commands';
import { composing } from '@/lib/composing';
import { missingAt } from '@/lib/data/conversation-stream';
import { useChatMatches } from '@/lib/data/search';
import { host } from '@/lib/host';
import { findPressed } from '@/lib/shortcuts';
import { ChevronDown, ChevronUp, Search, X } from 'lucide-react';
import {
  type KeyboardEvent,
  type RefObject,
  useCallback,
  useDeferredValue,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useMemo,
  useState,
} from 'react';

export type Arrival = { at: number; q?: string; visit?: number };

type Jump = { arriving: boolean; at: number };

type Find =
  | { jump?: Jump; kind: 'closed' }
  | { asked: number; jump?: Jump; kind: 'open'; text: string };

function arrivedAt({ at, q }: Arrival): Find {
  const jump = { arriving: true, at };

  return q === undefined
    ? { jump, kind: 'closed' }
    : { asked: 0, jump, kind: 'open', text: q };
}

const SETTLE_FRAMES = 10;

const noWords: readonly string[] = [];

export function useFind({
  arrival,
  id,
  transcript: { after, items, keyed, loading, loadTo },
  viewport,
}: {
  arrival: Arrival | undefined;
  id: number;
  transcript: ReturnType<typeof useTranscript>;
  viewport: RefObject<HTMLElement | null>;
}) {
  const { scrollToMessage } = useMessageScroller();

  const [adopted, setAdopted] = useState<Arrival>();
  const [find, setFind] = useState<Find>({ kind: 'closed' });
  const [input, setInput] = useState<HTMLInputElement | null>(null);
  const [landing, setLanding] = useState<Jump>();

  if (arrival && arrival !== adopted) {
    setAdopted(arrival);
    setFind(arrivedAt(arrival));
  }

  const { jump } = find;

  const open = find.kind === 'open';
  const { asked, text } = open ? find : { asked: 0, text: '' };

  const setJump = (next: Jump) => setFind((last) => ({ ...last, jump: next }));

  const query = useDeferredValue(text.trim());

  const searching = open && query !== '';

  const matches = useChatMatches(id, searching ? query : '');

  const found = searching ? matches.data : undefined;

  const entries = useMemo<readonly number[]>(
    () => (found?.entries ?? []).filter((entry) => entry > after),
    [after, found?.entries]
  );

  const current = jump?.at;

  const newest = entries.at(-1);

  const settled = !matches.isPlaceholderData;

  if (
    newest !== undefined &&
    settled &&
    (current === undefined || !entries.includes(current))
  ) {
    setJump({ arriving: false, at: newest });
  }

  const words = (settled && found?.words) || noWords;

  const pattern = useMemo(
    () => (searching ? foundPattern(query, words) : undefined),
    [query, searching, words]
  );

  const missing =
    current === undefined || !items || missingAt(items, current) !== undefined;

  if (jump && jump !== landing && !missing && !loading) {
    setLanding(jump);
  }

  const ready = items !== undefined;

  const onJump = useEffectEvent((at: number) => {
    if (missing) {
      loadTo(at);
    }
  });

  useEffect(() => {
    if (jump && ready) {
      onJump(jump.at);
    }
  }, [jump, ready]);

  const place = (at: number) => {
    const root = viewport.current;
    const target = rowAt(keyed, at);
    const row = root && target && rowElement(root, target.key);

    return row ? { root, row, target } : undefined;
  };

  const onLand = useEffectEvent(
    ({ arriving, at }: Jump, marked: RegExp | undefined) => {
      const placed = place(at);

      if (!placed || (!arriving && !marked)) {
        return undefined;
      }

      const { root, row, target } = placed;

      const third = root.clientHeight / 3;

      const word = () =>
        marked && entryRanges(row, target.row, at, marked).at(0);

      scrollToMessage(target.key, { align: 'start', scrollMargin: third });

      word()?.startContainer.parentElement?.scrollIntoView({
        block: 'nearest',
        inline: 'nearest',
      });

      const frame = { current: 0 };

      const settle = (left: number) => {
        const { top } = (word() ?? row).getBoundingClientRect();

        root.scrollTop += top - root.getBoundingClientRect().top - third;

        if (left > 0) {
          frame.current = requestAnimationFrame(() => settle(left - 1));
        }
      };

      settle(SETTLE_FRAMES);

      return () => cancelAnimationFrame(frame.current);
    }
  );

  useLayoutEffect(
    () => (landing ? onLand(landing, pattern) : undefined),
    [landing, pattern]
  );

  const onWash = useEffectEvent((at: number) => {
    const row = place(at)?.row;

    row?.setAttribute('data-found', '');

    return () => row?.removeAttribute('data-found');
  });

  useLayoutEffect(
    () => (landing?.arriving ? onWash(landing.at) : undefined),
    [landing]
  );

  useLayoutEffect(() => {
    const root = viewport.current;

    if (!pattern || !root) {
      return undefined;
    }

    const rangesAt = (entry: number) => {
      const target = rowAt(keyed, entry);
      const row = target && rowElement(root, target.key);

      return row ? entryRanges(row, target.row, entry, pattern) : [];
    };

    const paint = () => {
      markRanges(
        'found',
        entries.filter((entry) => entry !== current).flatMap(rangesAt)
      );
      markRanges(
        'found-current',
        current === undefined ? [] : rangesAt(current)
      );
    };

    paint();

    const observer = new MutationObserver(paint);

    observer.observe(root, {
      characterData: true,
      childList: true,
      subtree: true,
    });

    return () => {
      observer.disconnect();
      clearMarks();
    };
  }, [current, entries, keyed, pattern, viewport]);

  const ask = useEffectEvent(() => {
    if (!open) {
      setLanding(undefined);
    }

    setFind((last) =>
      last.kind === 'open'
        ? { ...last, asked: last.asked + 1 }
        : { asked: 1, kind: 'open', text: '' }
    );
  });

  const onKeyDown = useEffectEvent((event: globalThis.KeyboardEvent) => {
    const focused = document.activeElement;

    const elsewhere =
      focused?.closest('[role=dialog]') ||
      (focused === input && host.can('page.find'));

    if (findPressed(event) && !elsewhere) {
      event.preventDefault();
      ask();
    }
  });

  useEffect(() => {
    const stopCommands = onCommand((command) => {
      if (command === 'find') {
        ask();
      }
    });

    window.addEventListener('keydown', onKeyDown);

    return () => {
      stopCommands();
      window.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  useEffect(() => {
    if (asked > 0) {
      input?.focus();
      input?.select();
    }
  }, [asked, input]);

  const close = useCallback(() => {
    setFind({ kind: 'closed' });
    setLanding(undefined);
  }, []);

  return {
    close,
    failed: searching && matches.isError,
    index: current === undefined ? -1 : entries.indexOf(current),
    onInput: setInput,
    onText: (value: string) =>
      setFind((last) =>
        last.kind === 'open'
          ? {
              ...last,
              jump: last.jump && { ...last.jump, arriving: false },
              text: value,
            }
          : last
      ),
    open,
    pending: searching && matches.isPending,
    row: current === undefined ? undefined : rowAt(keyed, current)?.key,
    searching,
    step: (by: number) => {
      const index = current === undefined ? -1 : entries.indexOf(current);

      const at = entries.at((index + by) % entries.length);

      if (at !== undefined) {
        setJump({ arriving: false, at });
      }
    },
    text,
    total: entries.length,
  };
}

function countLabel({
  failed,
  index,
  pending,
  searching,
  total,
}: ReturnType<typeof useFind>) {
  if (failed) {
    return 'Couldn’t search';
  }

  if (!searching || pending) {
    return '';
  }

  return total > 0 ? `${index + 1} of ${total}` : 'No matches';
}

export function FindBar({
  find,
  onClose,
}: {
  find: ReturnType<typeof useFind>;
  onClose: () => void;
}) {
  const { onInput, onText, step, text, total } = find;

  const onKeyDown = (event: KeyboardEvent) => {
    if (composing(event)) {
      return;
    }

    if (event.key === 'Enter') {
      event.preventDefault();
      step(event.shiftKey ? -1 : 1);
    }

    if (event.key === 'Escape') {
      event.preventDefault();
      onClose();
    }
  };

  return (
    <search
      aria-label='Find in this chat'
      className='flex items-center gap-0.5 border-b px-2 py-1 md:absolute md:top-2 md:right-4 md:z-10 md:w-80 md:rounded-control md:border-b-0 md:bg-popover md:p-1 md:shadow-md md:ring-1 md:ring-foreground/10'
    >
      <Search
        aria-hidden='true'
        className='ml-1.5 size-4 shrink-0 text-muted-foreground'
      />
      <Input
        aria-label='Find in this chat'
        autoComplete='off'
        className='h-7 flex-1 border-0 px-1.5 dark:bg-transparent'
        onChange={(event) => onText(event.target.value)}
        onKeyDown={onKeyDown}
        placeholder='Find in this chat…'
        ref={onInput}
        spellCheck={false}
        value={text}
      />
      <span
        aria-live='polite'
        className='shrink-0 px-1 text-xs text-muted-foreground tabular-nums'
      >
        {countLabel(find)}
      </span>
      <IconButton
        className='pointer-coarse:size-11'
        disabled={total === 0}
        label='Previous match'
        onClick={() => step(-1)}
        size='icon-sm'
      >
        <ChevronUp aria-hidden='true' />
      </IconButton>
      <IconButton
        className='pointer-coarse:size-11'
        disabled={total === 0}
        label='Next match'
        onClick={() => step(1)}
        size='icon-sm'
      >
        <ChevronDown aria-hidden='true' />
      </IconButton>
      <IconButton
        className='pointer-coarse:size-11'
        label='Close'
        onClick={onClose}
        size='icon-sm'
      >
        <X aria-hidden='true' />
      </IconButton>
    </search>
  );
}
