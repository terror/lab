import { BudgetPanel } from '@/components/settings/budget';
import { LoadError } from '@/components/shared/load-error';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { ListRow } from '@/components/ui/list-row';
import { PageHeader } from '@/components/ui/page';
import { Pills } from '@/components/ui/pills';
import { RollingNumber } from '@/components/ui/rolling-number';
import { SectionHeading } from '@/components/ui/section-heading';
import { Skeleton } from '@/components/ui/skeleton';
import { type Usage, usageQueryOptions, usageRange } from '@/lib/data/usage';
import { useMoment } from '@/lib/feel/moment';
import { fade, spring } from '@/lib/feel/motion';
import { calendarDate, formatSpend, spendFormat } from '@/lib/format';
import { usePersistentState } from '@/lib/storage';
import { cn } from '@/lib/utils';
import { conversationTitle } from '@lab/client/chats';
import { type Format } from '@number-flow/react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { AnimatePresence, m } from 'motion/react';
import { useEffect, useId, useRef, useState } from 'react';

const ranges = [
  { label: '7 days', value: '7' },
  { label: '30 days', value: '30' },
  { label: '90 days', value: '90' },
];

const compactFormat = {
  maximumFractionDigits: 1,
  notation: 'compact',
} as const satisfies Format;

const compact = new Intl.NumberFormat('en-US', compactFormat);

type Day = Usage['daily'][number];

function Stat({
  format,
  label,
  value,
}: {
  format?: Format;
  label: string;
  value: number;
}) {
  return (
    <Card className='gap-1 px-4 py-3' variant='inset'>
      <span className='text-xs text-muted-foreground'>{label}</span>
      <RollingNumber
        className='text-2xl font-semibold tracking-tight'
        format={format}
        value={value}
      />
    </Card>
  );
}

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
        {compact.format(day.tokens)} tokens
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

function SpendChart({ daily, rise }: { daily: Day[]; rise: boolean }) {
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
            aria-label={`${calendarDate(entry.date)}: ${formatSpend(entry.cost)}, ${compact.format(entry.tokens)} tokens`}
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

function Models({ models }: { models: Usage['models'] }) {
  return (
    <section className='flex flex-col gap-2'>
      <SectionHeading>By model</SectionHeading>
      <table className='w-full text-sm'>
        <thead className='text-xs text-muted-foreground'>
          <tr>
            <th className='py-2 text-left font-normal'>Model</th>
            <th className='py-2 text-right font-normal'>Responses</th>
            <th className='py-2 text-right font-normal'>Tokens</th>
            <th className='py-2 text-right font-normal'>Spend</th>
          </tr>
        </thead>
        <tbody className='tabular-nums'>
          {models.map((model) => (
            <tr key={`${model.provider}:${model.model}`} className='border-t'>
              <td className='py-2 pr-4'>
                <span className='block truncate'>{model.name}</span>
              </td>
              <td className='py-2 text-right'>{model.responses}</td>
              <td className='py-2 text-right'>
                {compact.format(model.input + model.output)}
              </td>
              <td className='py-2 text-right'>{formatSpend(model.cost)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

function Chats({ conversations }: { conversations: Usage['conversations'] }) {
  return (
    <section className='flex flex-col gap-2'>
      <SectionHeading>Most expensive chats</SectionHeading>
      <ul className='flex flex-col gap-0.5'>
        {conversations.map(({ cost, id, title }) => (
          <ListRow key={id} asChild>
            <Link params={{ id }} to='/c/$id'>
              <span className='min-w-0 flex-1 truncate'>
                {conversationTitle(title)}
              </span>
              <span className='shrink-0 text-muted-foreground tabular-nums'>
                {formatSpend(cost)}
              </span>
            </Link>
          </ListRow>
        ))}
      </ul>
    </section>
  );
}

function UsageSkeleton() {
  return (
    <div aria-busy='true' className='flex flex-col gap-6'>
      <div className='grid grid-cols-2 gap-3 sm:grid-cols-4'>
        {[0, 1, 2, 3].map((stat) => (
          <Skeleton key={stat} className='h-17 rounded-card' />
        ))}
      </div>
      <Skeleton className='h-40 rounded-card' />
    </div>
  );
}

export function UsagePanel() {
  const [days, setDays] = usePersistentState(...usageRange);

  const usage = useQuery({
    ...usageQueryOptions(days),
    placeholderData: keepPreviousData,
  });

  const { data } = usage;

  const rises = useMoment('places.ledger').on;

  const [shown, setShown] = useState({ days, risen: false });

  if (usage.isSuccess && !usage.isPlaceholderData && shown.days !== days) {
    setShown({ days, risen: true });
  }

  return (
    <>
      <PageHeader
        description='Estimated costs and token usage.'
        title='Usage'
      />
      <BudgetPanel />
      <section className='flex flex-col gap-4'>
        <SectionHeading
          actions={
            <Pills
              label='Range'
              onValueChange={(value) => setDays(Number(value))}
              options={ranges}
              value={String(days)}
            />
          }
        >
          Spend
        </SectionHeading>
        {usage.isPending && <UsageSkeleton />}
        {usage.isLoadingError && (
          <LoadError onRetry={() => usage.refetch()} subject='usage' />
        )}
        {data?.models.length === 0 && (
          <EmptyState
            description='Spend and tokens show up here after your first chat in this range.'
            title='Nothing spent yet'
          />
        )}
        {data && data.models.length > 0 && (
          <div
            aria-busy={usage.isPlaceholderData || undefined}
            className='flex flex-col gap-4 transition-opacity duration-base aria-busy:opacity-60'
          >
            <div className='grid grid-cols-2 gap-3 sm:grid-cols-4'>
              <Stat
                format={spendFormat(data.summary?.cost ?? 0)}
                label='Total'
                value={data.summary?.cost ?? 0}
              />
              <Stat
                format={compactFormat}
                label='Input tokens'
                value={data.summary?.input ?? 0}
              />
              <Stat
                format={compactFormat}
                label='Output tokens'
                value={data.summary?.output ?? 0}
              />
              <Stat label='Responses' value={data.summary?.responses ?? 0} />
            </div>
            <SpendChart
              key={shown.days}
              daily={data.daily}
              rise={shown.risen && rises}
            />
          </div>
        )}
      </section>
      {data && data.models.length > 0 && <Models models={data.models} />}
      {data && data.conversations.length > 0 && (
        <Chats conversations={data.conversations} />
      )}
    </>
  );
}
