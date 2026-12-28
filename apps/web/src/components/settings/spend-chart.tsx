import type { Usage } from '@/lib/data/usage';
import { fade, spring } from '@/lib/feel/motion';
import { calendarDate, formatCompact, formatSpend } from '@/lib/format';
import { cn } from '@/lib/utils';
import { AnimatePresence, m } from 'motion/react';
import { useEffect, useId, useRef, useState } from 'react';

type Day = Usage['daily'][number];

function Caption({ day, daily }: { day: Day | undefined; daily: Day[] }) {
  const max = Math.max(0, ...daily.map(({ cost }) => cost));
  const peak = daily.find(({ cost }) => cost === max);

  if (day) {
    return (
      <m.span
        animate={{ opacity: 1 }}
        className='tabular-nums'
        initial={{ opacity: 0 }}
        transition={fade.fast}
      >
        {calendarDate(day.date)} · {formatSpend(day.cost)} ·{' '}
        {formatCompact(day.tokens)} tokens
      </m.span>
    );
  }

  if (!peak || max === 0) {
    return null;
  }

  return (
    <m.span
      animate={{ opacity: 1 }}
      className='text-muted-foreground tabular-nums'
      initial={{ opacity: 0 }}
      transition={fade.fast}
    >
      Most on {calendarDate(peak.date)} · {formatSpend(max)}
    </m.span>
  );
}

export function SpendChart({ daily, rise }: { daily: Day[]; rise: boolean }) {
  const label = useId();
  const bars = useRef<HTMLDivElement>(null);

  const [pointed, setPointed] = useState<string>();
  const [focused, setFocused] = useState<string>();
  const [stop, setStop] = useState<string>();

  const shown = pointed ?? focused;
  const day = daily.find(({ date }) => date === shown);

  const max = Math.max(0, ...daily.map(({ cost }) => cost));

  const first = daily[0];
  const last = daily.at(-1);

  const reachable = daily.some(({ date }) => date === stop) ? stop : last?.date;

  useEffect(() => {
    if (pointed === undefined) {
      return undefined;
    }

    const away = (event: PointerEvent) => {
      if (
        !(event.target instanceof Node) ||
        !bars.current?.contains(event.target)
      ) {
        setPointed(undefined);
      }
    };

    document.addEventListener('pointerdown', away);

    return () => document.removeEventListener('pointerdown', away);
  }, [pointed]);

  const dateAt = (event: React.PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();

    const index = Math.floor(
      ((event.clientX - box.left) / box.width) * daily.length
    );

    return daily[Math.min(Math.max(index, 0), daily.length - 1)]?.date;
  };

  const onKeyDown = (event: React.KeyboardEvent, index: number) => {
    if (event.altKey || event.ctrlKey || event.metaKey) {
      return;
    }

    const targets: Record<string, number> = {
      ArrowLeft: Math.max(index - 1, 0),
      ArrowRight: Math.min(index + 1, daily.length - 1),
      End: daily.length - 1,
      Home: 0,
    };

    const target = targets[event.key];

    if (target === undefined) {
      return;
    }

    event.preventDefault();

    const bar = bars.current?.children[target];

    if (bar instanceof HTMLElement) {
      bar.focus();
    }
  };

  return (
    <figure aria-labelledby={label} className='flex flex-col gap-3'>
      <figcaption className='flex flex-col gap-x-4 text-sm sm:flex-row sm:items-baseline sm:justify-between'>
        <span className='font-medium text-muted-foreground' id={label}>
          Daily spend
        </span>
        <span className='min-w-0 truncate'>
          <AnimatePresence initial={false} mode='wait'>
            <Caption key={day?.date ?? 'peak'} day={day} daily={daily} />
          </AnimatePresence>
        </span>
      </figcaption>
      <div
        ref={bars}
        className='flex h-40 touch-pan-y items-end gap-0.5 border-b'
        onPointerCancel={() => setPointed(undefined)}
        onPointerDown={(event) => {
          if (event.pointerType === 'touch') {
            const date = dateAt(event);

            setPointed((current) => (current === date ? undefined : date));
          }
        }}
        onPointerLeave={(event) => {
          if (event.pointerType !== 'touch') {
            setPointed(undefined);
          }
        }}
        onPointerMove={(event) => {
          if (event.pointerType !== 'touch' || event.buttons > 0) {
            setPointed(dateAt(event));
          }
        }}
      >
        {daily.map((entry, index) => (
          <button
            key={entry.date}
            aria-label={`${calendarDate(entry.date)}: ${formatSpend(entry.cost)}, ${formatCompact(entry.tokens)} tokens`}
            className='group flex h-full min-w-0 flex-1 items-end focus-ring-inset'
            data-active={entry.date === shown || undefined}
            onBlur={() =>
              setFocused((current) =>
                current === entry.date ? undefined : current
              )
            }
            onFocus={(event) => {
              setStop(entry.date);

              if (event.currentTarget.matches(':focus-visible')) {
                setFocused(entry.date);
              }
            }}
            onKeyDown={(event) => onKeyDown(event, index)}
            tabIndex={entry.date === reachable ? 0 : -1}
            type='button'
          >
            <m.span
              animate={{ scaleY: 1 }}
              className={cn(
                'min-h-0.5 w-full origin-bottom rounded-t-sm transition-colors',
                entry.cost > 0
                  ? 'bg-foreground/50 group-data-active:bg-foreground'
                  : 'bg-foreground/10 group-data-active:bg-foreground/25'
              )}
              initial={rise && { scaleY: 0 }}
              style={{
                height: max > 0 ? `${(entry.cost / max) * 100}%` : 0,
              }}
              transition={spring.glide}
            />
          </button>
        ))}
      </div>
      {first && last && (
        <div className='flex justify-between text-xs text-muted-foreground tabular-nums'>
          <span>{calendarDate(first.date)}</span>
          <span>{calendarDate(last.date)}</span>
        </div>
      )}
    </figure>
  );
}
