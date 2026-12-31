import { BudgetPanel } from '@/components/settings/budget';
import { LoadError } from '@/components/shared/load-error';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { Pills } from '@/components/ui/pills';
import { RollingNumber } from '@/components/ui/rolling-number';
import { SectionHeading } from '@/components/ui/section-heading';
import { Skeleton } from '@/components/ui/skeleton';
import { USAGE_YEAR, usageQueryOptions, usageRange } from '@/lib/data/usage';
import { useMoment } from '@/lib/feel/moment';
import { compactFormat, spendFormat } from '@/lib/format';
import { usePersistentState } from '@/lib/storage';
import type { Format } from '@number-flow/react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useState } from 'react';

import { SettingsHeader } from './settings-header';
import { SpendChart } from './spend-chart';
import { Chats, Models } from './usage-breakdown';
import { YearChart } from './year-chart';

const ranges = [
  { label: '7 days', value: '7' },
  { label: '30 days', value: '30' },
  { label: '90 days', value: '90' },
];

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

function PastYear() {
  const year = useQuery(usageQueryOptions(USAGE_YEAR));

  if (year.isPending) {
    return <Skeleton aria-busy='true' className='h-78 rounded-card sm:h-44' />;
  }

  if (year.isLoadingError) {
    return <LoadError onRetry={() => year.refetch()} subject='the past year' />;
  }

  return <YearChart daily={year.data.daily} />;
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
      <SettingsHeader
        description='Estimated costs and token usage.'
        section='usage'
      />
      <PastYear />
      <BudgetPanel />
      <section className='flex flex-col gap-4'>
        <SectionHeading
          className='flex-wrap'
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
