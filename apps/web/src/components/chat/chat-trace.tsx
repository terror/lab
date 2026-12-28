import { CompactLoadError } from '@/components/shared/load-error';
import { Button } from '@/components/ui/button';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible';
import { ListSkeleton } from '@/components/ui/list-row';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { copyText } from '@/lib/clipboard';
import { usePreference } from '@/lib/data/preferences';
import { type TraceStep, traceQueryOptions } from '@/lib/data/trace';
import { notify, notifyError } from '@/lib/feel/notify';
import { usePhone } from '@/lib/media';
import { cn } from '@/lib/utils';
import { useQuery } from '@tanstack/react-query';
import { ChevronRight, Copy } from 'lucide-react';
import { useState } from 'react';

function heading({ agent, title }: TraceStep) {
  return agent === null ? title : `${agent} · ${title}`;
}

function stepText(step: TraceStep) {
  const facts = [`entry ${step.id}`, step.at, ...step.facts].filter(Boolean);

  return [`=== ${heading(step)} ===`, facts.join(' · '), '', step.text].join(
    '\n'
  );
}

function traceText(id: number, steps: readonly TraceStep[]) {
  return [`Trace of chat ${id}`, ...steps.map(stepText)].join('\n\n');
}

function Step({ step }: { step: TraceStep }) {
  return (
    <Collapsible className='group/step'>
      <CollapsibleTrigger className='flex w-full items-center gap-2 rounded-menu px-3 py-2 text-left focus-ring-inset transition-colors hover:bg-muted'>
        <span className='flex min-w-0 flex-1 flex-col'>
          <span
            className={cn(
              'truncate font-medium',
              step.failed && 'text-destructive'
            )}
          >
            {heading(step)}
          </span>
          {step.facts.length > 0 && (
            <span className='text-xs text-muted-foreground'>
              {step.facts.join(' · ')}
            </span>
          )}
        </span>
        <ChevronRight
          aria-hidden='true'
          className='size-4 shrink-0 text-muted-foreground transition-transform group-data-[state=open]/step:rotate-90'
        />
      </CollapsibleTrigger>
      <CollapsibleContent>
        <pre className='mx-3 mb-2 max-h-96 overflow-y-auto rounded-card bg-muted p-3 font-mono text-xs wrap-anywhere whitespace-pre-wrap'>
          {step.text}
        </pre>
      </CollapsibleContent>
    </Collapsible>
  );
}

function Steps({ id }: { id: number }) {
  const trace = useQuery(traceQueryOptions(id));

  if (trace.isPending) {
    return <ListSkeleton />;
  }

  if (trace.isLoadingError) {
    return (
      <CompactLoadError onRetry={() => trace.refetch()} subject='the trace' />
    );
  }

  const { steps } = trace.data;

  return (
    <>
      <Button
        className='self-start'
        onClick={() =>
          void copyText(traceText(id, steps))
            .then(() => notify('Trace copied.'))
            .catch((error: Error) => notifyError(error.message))
        }
        size='sm'
        variant='outline'
      >
        <Copy aria-hidden='true' />
        Copy trace
      </Button>
      <ul className='-mx-3 flex flex-col gap-0.5'>
        {steps.map((step) => (
          <li key={step.id}>
            <Step step={step} />
          </li>
        ))}
      </ul>
    </>
  );
}

function ChatTrace({
  id,
  onOpenChange,
  open,
}: {
  id: number;
  onOpenChange: (open: boolean) => void;
  open: boolean;
}) {
  const phone = usePhone();

  return (
    <Sheet onOpenChange={onOpenChange} open={open}>
      <SheetContent
        className={
          phone
            ? 'max-h-4/5 gap-0 overflow-y-auto rounded-t-dialog'
            : 'gap-0 overflow-y-auto data-[side=right]:sm:max-w-2xl'
        }
        side={phone ? 'bottom' : 'right'}
      >
        <SheetHeader className='pr-12'>
          <SheetTitle>Trace</SheetTitle>
          <SheetDescription>
            Everything the model read, wrote, and ran in this chat.
          </SheetDescription>
        </SheetHeader>
        <div className='flex flex-col gap-4 px-4 pb-4'>
          <Steps id={id} />
        </div>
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
