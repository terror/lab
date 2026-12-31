import { ErrorMessage } from '@/components/shared/error-message';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { RollingNumber } from '@/components/ui/rolling-number';
import { ago } from '@/lib/time';
import { RotateCw } from 'lucide-react';
import { useEffect, useState } from 'react';

export function VersionMenu({
  from,
  onOpenChange,
  onRetry,
  onSelect,
  shown,
  versions,
}: {
  from: number;
  onOpenChange?: (open: boolean) => void;
  onRetry?: () => unknown;
  onSelect: (version: number) => void;
  shown: number;
  versions?: readonly { at: string; by?: string; version: number }[];
}) {
  const [rolled, setRolled] = useState(from);

  useEffect(() => {
    const frame = requestAnimationFrame(() => setRolled(shown));

    return () => cancelAnimationFrame(frame);
  }, [shown]);

  return (
    <DropdownMenu onOpenChange={onOpenChange}>
      <DropdownMenuTrigger asChild>
        <Button
          aria-label={`Version ${shown}`}
          className='text-muted-foreground'
          size='sm'
          variant='ghost'
        >
          <span>
            v<RollingNumber value={rolled} />
          </span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align='start' className='max-h-80 overflow-y-auto'>
        <DropdownMenuLabel>Versions</DropdownMenuLabel>
        {onRetry && (
          <>
            <ErrorMessage className='px-1.5 py-1'>
              Couldn’t load versions.
            </ErrorMessage>
            <DropdownMenuItem
              onSelect={(event) => {
                event.preventDefault();
                void onRetry();
              }}
            >
              <RotateCw aria-hidden='true' />
              Retry
            </DropdownMenuItem>
          </>
        )}
        <DropdownMenuRadioGroup
          onValueChange={(value) => onSelect(Number(value))}
          value={String(shown)}
        >
          {versions?.map(({ at, by, version }) => (
            <DropdownMenuRadioItem key={version} value={String(version)}>
              Version {version}
              <span className='ml-auto pl-4 text-muted-foreground'>
                {by ? `${by}, ${ago(at)}` : ago(at)}
              </span>
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function VersionBar({
  onLatest,
  onRestore,
  restoring,
  version,
}: {
  onLatest: () => void;
  onRestore: (() => void) | undefined;
  restoring: boolean;
  version: number;
}) {
  return (
    <output className='flex items-center gap-2 px-4 pb-2 text-sm text-muted-foreground'>
      <span className='mr-auto truncate'>
        You’re looking at version {version}
      </span>
      <Button onClick={onLatest} size='sm' variant='ghost'>
        Back to latest
      </Button>
      {onRestore && (
        <Button disabled={restoring} onClick={onRestore} size='sm'>
          Restore
        </Button>
      )}
    </output>
  );
}
