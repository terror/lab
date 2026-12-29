import { CompactLoadError } from '@/components/shared/load-error';
import { ListSkeleton } from '@/components/ui/list-row';
import { Sheet, SheetContent } from '@/components/ui/sheet';
import { usePreference } from '@/lib/data/preferences';
import { traceQueryOptions } from '@/lib/data/trace';
import { usePhone } from '@/lib/media';
import { cn } from '@/lib/utils';
import { useQuery } from '@tanstack/react-query';
import { useCallback, useState } from 'react';

import { TraceHeader } from './trace/trace-header';
import { TraceView } from './trace/trace-view';

function Trace({ id, run }: { id: number; run?: number }) {
  const trace = useQuery(traceQueryOptions(id));

  if (trace.data) {
    return <TraceView id={id} run={run} steps={trace.data.steps} />;
  }

  return (
    <>
      <TraceHeader summary='Everything the model read, wrote, and ran in this chat.' />
      <div className='p-4'>
        {trace.isLoadingError ? (
          <CompactLoadError
            onRetry={() => trace.refetch()}
            subject='the trace'
          />
        ) : (
          <ListSkeleton />
        )}
      </div>
    </>
  );
}

function ChatTrace({
  id,
  onOpenChange,
  open,
  run,
}: {
  id: number;
  onOpenChange: (open: boolean) => void;
  open: boolean;
  run?: number;
}) {
  const phone = usePhone();

  return (
    <Sheet onOpenChange={onOpenChange} open={open}>
      <SheetContent
        className={cn(
          'gap-0 data-[side=right]:w-full data-[side=right]:sm:w-11/12 data-[side=right]:sm:max-w-6xl',
          phone && 'rounded-t-dialog data-[side=bottom]:h-11/12'
        )}
        onOpenAutoFocus={(event) => {
          event.preventDefault();

          if (event.currentTarget instanceof HTMLElement) {
            event.currentTarget.focus();
          }
        }}
        side={phone ? 'bottom' : 'right'}
      >
        <Trace id={id} run={run} />
      </SheetContent>
    </Sheet>
  );
}

export function useTraceMenu({ id, owned }: { id: number; owned: boolean }) {
  const [developerMode] = usePreference('developerMode');
  const [open, setOpen] = useState(false);

  if (!developerMode || !owned) {
    return { items: {}, sheet: undefined };
  }

  return {
    items: { onTrace: () => setOpen(true) },
    sheet: <ChatTrace id={id} onOpenChange={setOpen} open={open} />,
  };
}

export function useRunTrace({ id, owned }: { id: number; owned: boolean }) {
  const [developerMode] = usePreference('developerMode');
  const [open, setOpen] = useState(false);
  const [run, setRun] = useState<number>();

  const onView = useCallback((entryId: number) => {
    setRun(entryId);
    setOpen(true);
  }, []);

  if (!developerMode || !owned) {
    return { onView: undefined, sheet: undefined };
  }

  return {
    onView,
    sheet: <ChatTrace id={id} onOpenChange={setOpen} open={open} run={run} />,
  };
}
