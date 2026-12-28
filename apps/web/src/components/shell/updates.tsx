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
  type ChangelogEntry,
  changelogQueryOptions,
  latestVersionQueryOptions,
  loadedVersionQueryOptions,
  useSeenVersion,
} from '@/lib/data/version';
import { notify } from '@/lib/feel/notify';
import { shortDate } from '@/lib/format';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';

const DEVELOPMENT = 'development';

export function Changelog({
  entries,
  onClose,
}: {
  entries: ChangelogEntry[];
  onClose: () => void;
}) {
  const done = useRef<HTMLButtonElement>(null);

  return (
    <Dialog
      onOpenChange={(open) => {
        if (!open) {
          onClose();
        }
      }}
      open
    >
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
          {entries.map(({ date, description, sha, title, url }) => (
            <li key={sha} className='flex flex-col gap-1'>
              <div className='flex items-baseline justify-between gap-4'>
                <a
                  className='text-sm font-medium hover:underline'
                  href={url}
                  rel='noreferrer'
                  target='_blank'
                >
                  {title}
                </a>
                {date && (
                  <span className='shrink-0 text-xs text-muted-foreground tabular-nums'>
                    {shortDate(date)}
                  </span>
                )}
              </div>
              {description && (
                <p className='text-sm leading-relaxed text-muted-foreground'>
                  {description}
                </p>
              )}
            </li>
          ))}
        </ul>
        <DialogFooter>
          <Button onClick={onClose} ref={done}>
            Done
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function PendingChangelog({
  loaded,
  onDone,
  since,
}: {
  loaded: string;
  onDone: () => void;
  since: string;
}) {
  const changelog = useQuery(changelogQueryOptions(since)).data;

  const current = changelog?.version === loaded;
  const entries = changelog?.entries ?? [];

  useEffect(() => {
    if (current && entries.length === 0) {
      onDone();
    }
  }, [current, entries.length, onDone]);

  if (!current || entries.length === 0) {
    return null;
  }

  return <Changelog entries={entries} onClose={onDone} />;
}

export function Updates() {
  const loaded = useQuery(loadedVersionQueryOptions).data?.version;
  const current = useQuery(latestVersionQueryOptions).data?.version;
  const [seen, setSeen] = useSeenVersion();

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

  const settled = loaded !== undefined && loaded === current;

  useEffect(() => {
    if (settled && loaded !== DEVELOPMENT && !seen) {
      setSeen(loaded);
    }
  }, [loaded, seen, setSeen, settled]);

  if (!settled || loaded === DEVELOPMENT || !seen || seen === loaded) {
    return null;
  }

  return (
    <PendingChangelog
      loaded={loaded}
      onDone={() => setSeen(loaded)}
      since={seen}
    />
  );
}
