import { type Day, usageYear } from '@/lib/data/usage-year';
import { calendarDate, formatCompact } from '@/lib/format';
import { cn } from '@/lib/utils';
import { useId, useRef, useState } from 'react';

import { usePointed } from './use-pointed';

const HALF = 26;

const LABEL_WEEKS = 3;

const fills = [
  'bg-foreground/8',
  'bg-usage-1',
  'bg-usage-2',
  'bg-usage-3',
  'bg-usage-4',
];

const month = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  timeZone: 'UTC',
});

type Cell = ReturnType<typeof usageYear>['cells'][number];

function monthLabels(cells: Cell[]) {
  const first = cells[0];
  const last = cells.at(-1);

  if (!first || !last) {
    return [];
  }

  const starts = cells
    .filter(({ date }) => date.endsWith('-01'))
    .map(({ date, week }) => ({ date, opening: false, week }));

  const next = starts[0]?.week ?? last.week;

  return [
    ...(next - first.week >= LABEL_WEEKS
      ? [{ date: first.date, opening: true, week: first.week }]
      : []),
    ...starts,
  ];
}

function dateAt({ clientX, clientY }: React.PointerEvent) {
  return document
    .elementFromPoint(clientX, clientY)
    ?.closest<HTMLElement>('[data-date]')?.dataset.date;
}

function described({ date, tokens }: Day) {
  return {
    date: calendarDate(date),
    tokens: `${formatCompact(tokens)} tokens`,
  };
}

function Swatch({ className, level }: { className?: string; level?: number }) {
  return (
    <span
      className={cn(
        level === undefined
          ? 'm-auto size-0.75 bg-foreground/20'
          : `size-full ${fills[level]}`,
        className
      )}
    />
  );
}

function Half({
  cells,
  children,
  last,
  start,
}: {
  cells: Cell[];
  children: React.ReactNode;
  last: number;
  start: number;
}) {
  const weeks = start > 0 ? last - start : Math.min(last, HALF);

  const later = start > 0;

  return (
    <div
      className='grid min-w-0 year-grid text-xs text-muted-foreground @xl:basis-(--weekdays) @xl:year-grid-wide'
      style={
        {
          '--weekdays': later ? '0rem' : '2rem',
          '--weeks': weeks,
          flexGrow: weeks,
        } as React.CSSProperties
      }
    >
      {monthLabels(cells).map(({ date, opening, week }) => (
        <span
          key={date}
          className={cn(
            'w-0 whitespace-nowrap',
            opening && later && '@xl:hidden',
            week > last - LABEL_WEEKS && 'hidden'
          )}
          style={{ gridColumn: week - start + 2, gridRow: 1 }}
        >
          {month.format(new Date(date))}
        </span>
      ))}
      {['Mon', 'Wed', 'Fri'].map((name, index) => (
        <span
          key={name}
          className={cn('self-center leading-none', later && '@xl:hidden')}
          style={{ gridColumn: 1, gridRow: index * 2 + 2 }}
        >
          {name}
        </span>
      ))}
      {children}
    </div>
  );
}

export function YearChart({ daily }: { daily: Day[] }) {
  const label = useId();
  const chart = useRef<HTMLDivElement>(null);

  const { pointed, pointer } = usePointed(chart);
  const [focused, setFocused] = useState<string>();
  const [stop, setStop] = useState<string>();

  const { cells, keyed, sentence, used } = usageYear(daily);

  if (used === 0) {
    return null;
  }

  const shown = pointed ?? focused;
  const day = daily.find(({ date }) => date === shown);

  const peak = daily.reduce((most, entry) =>
    entry.tokens > most.tokens ? entry : most
  );

  const caption = described(day ?? peak);

  const reachable = daily.some(({ date }) => date === stop)
    ? stop
    : daily.at(-1)?.date;

  const weeks = (cells.at(-1)?.week ?? 0) + 1;

  const halves = [0, HALF]
    .map((start) => ({
      cells: cells.filter(
        ({ week }) => week >= start && (start > 0 || week < HALF)
      ),
      start,
    }))
    .filter((half) => half.cells.length > 0);

  const onKeyDown = (event: React.KeyboardEvent, date: string) => {
    if (event.altKey || event.ctrlKey || event.metaKey) {
      return;
    }

    const index = daily.findIndex((entry) => entry.date === date);

    const targets: Record<string, number> = {
      ArrowDown: index + 1,
      ArrowLeft: index - 7,
      ArrowRight: index + 7,
      ArrowUp: index - 1,
      End: daily.length - 1,
      Home: 0,
    };

    const target = targets[event.key];

    if (target === undefined) {
      return;
    }

    event.preventDefault();

    chart.current
      ?.querySelector<HTMLElement>(`[data-date='${daily[target]?.date}']`)
      ?.focus();
  };

  return (
    <figure aria-labelledby={label} className='@container flex flex-col gap-3'>
      <figcaption className='flex flex-col gap-x-4 text-sm sm:flex-row sm:items-baseline sm:justify-between'>
        <span className='font-medium text-muted-foreground' id={label}>
          Past year
        </span>
        <span
          className={cn(
            'min-w-0 truncate tabular-nums',
            !day && 'text-muted-foreground'
          )}
        >
          {!day && 'Most on '}
          {caption.date} · {caption.tokens}
        </span>
      </figcaption>
      <div
        ref={chart}
        className='flex touch-pan-y flex-col gap-3 @xl:flex-row @xl:gap-0'
        {...pointer(dateAt)}
      >
        {halves.map((half) => (
          <Half key={half.start} {...half} last={weeks}>
            {half.cells.map((cell) => {
              const { date, tokens } = described(cell);

              return (
                <button
                  key={cell.date}
                  aria-label={`${date}: ${tokens}`}
                  className='flex aspect-square p-px focus-ring-inset data-active:z-10 data-active:outline-2 data-active:outline-foreground'
                  data-active={cell.date === shown || undefined}
                  data-date={cell.date}
                  onBlur={() =>
                    setFocused((current) =>
                      current === cell.date ? undefined : current
                    )
                  }
                  onFocus={(event) => {
                    setStop(cell.date);

                    if (event.currentTarget.matches(':focus-visible')) {
                      setFocused(cell.date);
                    }
                  }}
                  onKeyDown={(event) => onKeyDown(event, cell.date)}
                  style={{
                    gridColumn: cell.week - half.start + 2,
                    gridRow: cell.row + 2,
                  }}
                  tabIndex={cell.date === reachable ? 0 : -1}
                  type='button'
                >
                  <Swatch level={cell.level} />
                </button>
              );
            })}
          </Half>
        ))}
      </div>
      <div className='flex flex-wrap items-center justify-between gap-x-6 gap-y-2 text-sm text-muted-foreground'>
        <p>{sentence}</p>
        {keyed && (
          <div className='flex items-center gap-2 text-xs'>
            Less
            <span aria-hidden='true' className='flex gap-0.5'>
              {fills.map((fill, level) => (
                <Swatch key={fill} className='size-2.75' level={level} />
              ))}
            </span>
            More
          </div>
        )}
      </div>
    </figure>
  );
}
