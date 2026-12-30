import { Button } from '@/components/ui/button';
import { LiveMark } from '@/components/ui/live-mark';
import { useMoment } from '@/lib/feel/moment';
import { cn } from '@/lib/utils';
import { type ReactNode, useEffect, useRef, useState } from 'react';

const SEARCH_MS = 1_600;

const AGREE = 'Saturday works';

const ASK = '@Lab where can we go?';

const replies = [AGREE, ASK];

function Bubble({ children, name }: { children: string; name?: string }) {
  return (
    <div className={cn('flex flex-col gap-0.5', !name && 'items-end')}>
      {name && (
        <span className='pl-0.5 text-sm text-muted-foreground'>{name}</span>
      )}
      <p
        className={cn(
          'w-fit max-w-11/12 rounded-card bg-muted px-3.5 py-2 text-base/6 text-pretty',
          !name && 'motion-safe:animate-word-in'
        )}
      >
        {children}
      </p>
    </div>
  );
}

function FromLab({
  children,
  searching = false,
}: {
  children: ReactNode;
  searching?: boolean;
}) {
  return (
    <div className='flex items-start gap-3.5 motion-safe:animate-word-in'>
      <LiveMark className='size-7' state={searching ? 'searching' : 'idle'} />
      <p
        className={cn(
          'pt-0.5 text-base/6 text-pretty',
          searching && 'text-muted-foreground'
        )}
      >
        {children}
      </p>
    </div>
  );
}

export function SharedChat() {
  const log = useRef<HTMLDivElement>(null);
  const waits = useMoment('landing.talk').on;
  const [said, setSaid] = useState<string[]>([]);
  const [searching, setSearching] = useState(false);

  const waiting = searching && waits;

  useEffect(() => {
    if (!waiting) {
      return undefined;
    }

    const timer = window.setTimeout(() => setSearching(false), SEARCH_MS);

    return () => window.clearTimeout(timer);
  }, [waiting]);

  function say(next: string[]) {
    setSaid(next);
    log.current?.focus({ preventScroll: true });
  }

  return (
    <div className='flex w-full max-w-130 flex-col bench:min-h-124 bench:justify-end'>
      <div className='rounded-t-3xl border-4 border-b-0 border-shelf bg-card px-3.5 pt-4 pb-3.5 md:px-5 md:pt-5 md:pb-4'>
        <div
          ref={log}
          aria-label='Example chat'
          className='flex flex-col gap-2.5 rounded-control'
          role='log'
          tabIndex={-1}
        >
          <Bubble name='Ana'>Lunch on Saturday, all six of us?</Bubble>
          <Bubble name='Theo'>
            Outside, please. Not the place with the wasps.
          </Bubble>
          {said.map((text) => (
            <div key={text} className='contents'>
              <Bubble>{text}</Bubble>
              {text === ASK && waiting && (
                <FromLab searching>Searching the web</FromLab>
              )}
              {text === ASK && !waiting && (
                <FromLab>
                  Three places nearby can seat six outside. The closest is a ten
                  minute walk, and nobody mentions wasps.
                </FromLab>
              )}
            </div>
          ))}
        </div>
        <div className='mt-5 flex min-h-11 flex-wrap gap-2'>
          {replies
            .filter((text) => !said.includes(text))
            .map((text) => (
              <Button
                key={text}
                className='h-11 px-4 text-base'
                onClick={() => {
                  setSearching(searching || text === ASK);
                  say([...said, text]);
                }}
                variant='secondary'
              >
                {text}
              </Button>
            ))}
          {said.length === replies.length && !waiting && (
            <Button
              className='h-11 px-4 text-base'
              onClick={() => {
                setSearching(false);
                say([]);
              }}
              variant='secondary'
            >
              Start over
            </Button>
          )}
        </div>
      </div>
      <p className='h-22 pt-3 text-sm text-muted-foreground md:h-24 md:pt-4'>
        Pick a reply
      </p>
    </div>
  );
}
