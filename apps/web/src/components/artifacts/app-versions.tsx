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
import { useArtifactVersions } from '@/lib/data/artifacts';
import { ago } from '@lab/client/time';
import { RotateCw } from 'lucide-react';
import { useEffect, useState } from 'react';

export function VersionMenu({
  artifactId,
  conversationId,
  from,
  onSelect,
  shown,
  version,
}: {
  artifactId: string;
  conversationId: number;
  from: number;
  onSelect: (version: number) => void;
  shown: number;
  version: number;
}) {
  const [rolled, setRolled] = useState(from);
  const [open, setOpen] = useState(false);
  const versions = useArtifactVersions(conversationId, artifactId, open);

  useEffect(() => {
    const frame = requestAnimationFrame(() => setRolled(shown));

    return () => cancelAnimationFrame(frame);
  }, [shown]);

  if (version < 2) {
    return undefined;
  }

  return (
    <DropdownMenu onOpenChange={setOpen} open={open}>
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
        {versions.isLoadingError && (
          <>
            <ErrorMessage className='px-1.5 py-1'>
              Couldn’t load versions.
            </ErrorMessage>
            <DropdownMenuItem
              onSelect={(event) => {
                event.preventDefault();
                void versions.refetch();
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
          {versions.data?.map((item) => (
            <DropdownMenuRadioItem
              key={item.version}
              value={String(item.version)}
            >
              Version {item.version}
              <span className='ml-auto pl-4 text-muted-foreground'>
                {ago(item.at)}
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
