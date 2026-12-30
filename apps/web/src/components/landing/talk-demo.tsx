import { Button } from '@/components/ui/button';
import { Mention } from '@/components/ui/mention';
import { useMoment } from '@/lib/feel/moment';
import { cn } from '@/lib/utils';
import { ArrowUp } from 'lucide-react';
import { type ReactNode, useEffect, useState } from 'react';

import { DemoCard } from './demo-card';

const READING_MS = 1_400;

const QUIET_MS = 1_000;

function Line({
  bubble = false,
  children,
  name,
}: {
  bubble?: boolean;
  children: ReactNode;
  name: string;
}) {
  return (
    <div className='flex flex-col items-start gap-0.5'>
      <span className='text-sm text-muted-foreground'>{name}</span>
      <p
        className={cn(
          'max-w-130 text-base/6 text-pretty',
          bubble && 'rounded-card bg-background px-3.5 py-1.5 dark:bg-muted'
        )}
      >
        {children}
      </p>
    </div>
  );
}

function Reply({ named, waiting }: { named: boolean; waiting: boolean }) {
  if (waiting) {
    return (
      named && (
        <Line name='Lab'>
          <span className='text-muted-foreground'>Reading the chat</span>
        </Line>
      )
    );
  }

  if (named) {
    return (
      <Line name='Lab'>
        Courgette fritters, about 20 minutes. Grate it, squeeze it dry, mix in
        the eggs and feta, then fry spoonfuls.
      </Line>
    );
  }

  return (
    <>
      <Line bubble name='Theo'>
        toast
      </Line>
      <p className='text-sm text-muted-foreground'>
        Nobody wrote @Lab, so Lab stayed out.
      </p>
    </>
  );
}

function hintFor(naming: boolean, named: boolean) {
  if (!naming) {
    return 'Send it without @Lab this time.';
  }

  return named
    ? 'Switch @Lab off and send it again.'
    : 'Send it with @Lab this time.';
}

export function TalkDemo() {
  const waits = useMoment('landing.talk').on;
  const [named, setNamed] = useState(true);
  const [naming, setNaming] = useState(true);
  const [sent, setSent] = useState(false);

  const waiting = sent && waits;

  useEffect(() => {
    if (!waiting) {
      return undefined;
    }

    const timer = window.setTimeout(
      () => setSent(false),
      named ? READING_MS : QUIET_MS
    );

    return () => window.clearTimeout(timer);
  }, [named, waiting]);

  return (
    <>
      <DemoCard detail='You, Theo and Maya' label='Dinner tonight'>
        <div className='px-4 pt-4 pb-4 md:px-5 md:pb-5'>
          <div
            aria-label='Messages'
            className='flex min-h-82.5 flex-col gap-3 md:min-h-70'
            role='log'
          >
            <Line bubble name='Theo'>
              what’s for dinner
            </Line>
            <Line bubble name='Maya'>
              we have eggs, a courgette and some feta
            </Line>
            <p className='max-w-130 self-end rounded-card bg-background px-3.5 py-1.5 text-base/6 text-pretty dark:bg-muted'>
              {named && (
                <>
                  <Mention>@Lab</Mention>{' '}
                </>
              )}
              what can we make with that?
            </p>
            <Reply named={named} waiting={waiting} />
          </div>
          <div className='mt-5 flex min-h-15 items-center gap-1 rounded-3xl border bg-card py-2 pr-3 pl-2'>
            <Button
              aria-checked={naming}
              aria-label='Write @Lab'
              className='h-11 rounded-card px-1.5 text-base'
              onClick={() => setNaming(!naming)}
              role='switch'
              variant='link'
            >
              <Mention
                className={cn(
                  !naming && 'bg-muted text-muted-foreground line-through'
                )}
              >
                @Lab
              </Mention>
            </Button>
            <p className='min-w-0 flex-1 text-base/6'>
              what can we make with that?
            </p>
            <Button
              aria-disabled={waiting}
              aria-label='Send to the shared chat'
              className='size-9 rounded-full'
              onClick={() => {
                if (!waiting) {
                  setNamed(naming);
                  setSent(waits);
                }
              }}
              size='icon'
              variant={waiting ? 'secondary' : 'default'}
            >
              <ArrowUp aria-hidden='true' />
            </Button>
          </div>
          <p className='mt-3 text-center text-sm text-muted-foreground'>
            {hintFor(naming, named && !waiting)}
          </p>
        </div>
      </DemoCard>
      <p className='mt-4 max-w-150 text-sm/6 text-pretty text-muted-foreground'>
        The admin can’t open your chats in Lab, but does run the server that
        stores them. AI providers and the companies that host Lab handle
        messages too, as the{' '}
        <a
          className='text-foreground underline underline-offset-3'
          href='/privacy.html'
        >
          privacy page
        </a>{' '}
        explains.
      </p>
    </>
  );
}
