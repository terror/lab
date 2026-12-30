import { ErrorMessage } from '@/components/shared/error-message';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { ListSkeleton } from '@/components/ui/list-row';
import { useMoment } from '@/lib/feel/moment';
import { cn } from '@/lib/utils';
import type { UseQueryResult } from '@tanstack/react-query';
import { RotateCw, TriangleAlert } from 'lucide-react';
import { type ComponentProps, useTransition } from 'react';

type Retry = () => Promise<unknown>;

export function RetryButton({
  onRetry,
  ...props
}: Omit<ComponentProps<typeof Button>, 'disabled' | 'onClick'> & {
  onRetry: Retry;
}) {
  const [retrying, startRetry] = useTransition();

  return (
    <Button
      disabled={retrying}
      onClick={() =>
        startRetry(async () => {
          await onRetry();
        })
      }
      size='sm'
      variant='outline'
      {...props}
    >
      <RotateCw aria-hidden='true' />
      {retrying ? 'Retrying…' : 'Retry'}
    </Button>
  );
}

export function CompactLoadError({
  className,
  onRetry,
  subject,
}: {
  className?: string;
  onRetry: Retry;
  subject: string;
}) {
  return (
    <div className={cn('flex items-center justify-between gap-2', className)}>
      <ErrorMessage>Couldn’t load {subject}.</ErrorMessage>
      <RetryButton onRetry={onRetry} variant='quiet' />
    </div>
  );
}

export function LoadError({
  onRetry,
  subject,
}: {
  onRetry: Retry;
  subject: string;
}) {
  const pose = useMoment('error.pose').on;
  const warning = <TriangleAlert aria-hidden='true' className='size-5' />;

  return (
    <EmptyState
      action={<RetryButton onRetry={onRetry} />}
      description='Check your connection and try again.'
      glyph={pose ? undefined : warning}
      pose='tipped'
      role='alert'
      title={`Couldn’t load ${subject}`}
    />
  );
}

export function ListStatus({
  query,
  subject,
}: {
  query: Pick<UseQueryResult, 'isLoadingError' | 'isPending' | 'refetch'>;
  subject: string;
}) {
  if (query.isPending) {
    return <ListSkeleton />;
  }

  if (query.isLoadingError) {
    return <LoadError onRetry={() => query.refetch()} subject={subject} />;
  }

  return null;
}
