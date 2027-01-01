import { Description } from '@/components/changelog/description';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  changelogQueryOptions,
  latestVersionQueryOptions,
  loadedVersionQueryOptions,
} from '@/lib/data/version';
import { notify } from '@/lib/feel/notify';
import { calendarDate } from '@/lib/format';
import { usePersistentState } from '@/lib/storage';
import type { Change } from '@lab/protocol/changelog';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { z } from 'zod';

const DEVELOPMENT = 'development';

const LISTED = 20;

const seenSchema = z
  .object({ date: z.iso.date(), numbers: z.array(z.number()) })
  .optional();

type Seen = NonNullable<z.infer<typeof seenSchema>>;

function newestDay(changes: Change[]): Seen {
  const date = changes[0]?.date ?? '';

  return {
    date,
    numbers: changes
      .filter((change) => change.date === date)
      .map(({ number }) => number),
  };
}

function unseen(changes: Change[], seen: Seen) {
  return changes.filter(
    ({ date, number }) =>
      date > seen.date || (date === seen.date && !seen.numbers.includes(number))
  );
}

export function Changelog({
  changes,
  onClose,
}: {
  changes: Change[];
  onClose: () => void;
}) {
  const done = useRef<HTMLButtonElement>(null);

  return (
    <Dialog onOpenChange={onClose} open>
      <DialogContent
        className='flex max-h-11/12 flex-col sm:max-w-lg'
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          done.current?.focus();
        }}
      >
        <DialogHeader>
          <DialogTitle>What’s new</DialogTitle>
          <DialogDescription>
            Lab was updated since you last used it.
          </DialogDescription>
        </DialogHeader>
        <ul className='flex max-h-96 min-h-0 flex-col gap-5 overflow-y-auto'>
          {changes
            .slice(0, LISTED)
            .map(({ date, description, number, title }) => (
              <li key={number} className='flex flex-col gap-1'>
                <div className='flex items-baseline justify-between gap-4'>
                  <a
                    className='text-sm font-medium hover:underline'
                    href={`/changelog#${number}`}
                    rel='noreferrer'
                    target='_blank'
                  >
                    {title}
                  </a>
                  <span className='shrink-0 text-xs text-muted-foreground tabular-nums'>
                    {calendarDate(date)}
                  </span>
                </div>
                <Description className='text-sm leading-relaxed'>
                  {description}
                </Description>
              </li>
            ))}
        </ul>
        <DialogFooter>
          {changes.length > LISTED && (
            <Button asChild className='mr-auto -ml-2.5' variant='quiet'>
              <a href='/changelog' rel='noreferrer' target='_blank'>
                Show all changes
              </a>
            </Button>
          )}
          <Button onClick={onClose} ref={done}>
            Done
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function PendingChangelog() {
  const [seen, setSeen] = usePersistentState(
    'seen-changes',
    seenSchema,
    undefined
  );

  const [since] = useState(seen?.date);
  const changes = useQuery(changelogQueryOptions(since)).data;

  useEffect(() => {
    if (changes && !seen) {
      setSeen(newestDay(changes));
    }
  }, [changes, seen, setSeen]);

  if (!changes || !seen) {
    return null;
  }

  const pending = unseen(changes, seen);

  if (pending.length === 0) {
    return null;
  }

  return (
    <Changelog changes={pending} onClose={() => setSeen(newestDay(changes))} />
  );
}

export function Updates() {
  const loaded = useQuery(loadedVersionQueryOptions).data?.version;
  const current = useQuery(latestVersionQueryOptions).data?.version;

  useEffect(() => {
    if (!current || !loaded || current === loaded || current === DEVELOPMENT) {
      return;
    }

    notify('A new version of Lab is available.', {
      action: { label: 'Refresh', onClick: () => window.location.reload() },
      duration: Infinity,
      id: 'update',
    });
  }, [current, loaded]);

  if (!loaded || loaded === DEVELOPMENT) {
    return null;
  }

  return <PendingChangelog />;
}
