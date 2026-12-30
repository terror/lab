import { ConfirmDialog } from '@/components/shared/confirm-dialog';
import { ListStatus } from '@/components/shared/load-error';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { EmptyState } from '@/components/ui/empty-state';
import { IconButton } from '@/components/ui/icon-button';
import { ListRow } from '@/components/ui/list-row';
import { useAppSources, useRemoveAppSource } from '@/lib/data/artifacts';
import { emptyCopy } from '@/lib/feel/voice';
import { plural } from '@/lib/format';
import { Trash2 } from 'lucide-react';
import { useState } from 'react';

type AppPlace = { artifactId: string; conversationId: number };

type Source = NonNullable<ReturnType<typeof useAppSources>['data']>[number];

function SourceRow({
  app,
  source: { error, minutes, name, url },
}: {
  app: AppPlace;
  source: Source;
}) {
  const remove = useRemoveAppSource(app.conversationId, app.artifactId);

  const [confirming, setConfirming] = useState(false);

  return (
    <ListRow
      actions={
        <>
          <IconButton
            disabled={remove.isPending}
            label={`Remove ${name}`}
            onClick={() => setConfirming(true)}
            size='icon-sm'
            tip='Remove'
          >
            <Trash2 aria-hidden='true' />
          </IconButton>
          <ConfirmDialog
            action='Remove'
            description='The app won’t get anything new from this address. To add it again, ask Lab.'
            onConfirm={() => remove.mutate(name)}
            onOpenChange={setConfirming}
            open={confirming}
            title={`Remove ${name}?`}
          />
        </>
      }
    >
      <span className='flex min-w-0 flex-col'>
        <span className='break-all'>{url}</span>
        <span className='text-muted-foreground'>
          {error ??
            `Read every ${minutes === 1 ? 'minute' : plural(minutes, 'minute')} while the app is open`}
        </span>
      </span>
    </ListRow>
  );
}

function Sources({ app }: { app: AppPlace }) {
  const sources = useAppSources(app.conversationId, app.artifactId);

  if (!sources.data) {
    return <ListStatus query={sources} subject='live data' />;
  }

  if (sources.data.length === 0) {
    return <EmptyState {...emptyCopy('sources')} />;
  }

  return (
    <ul className='flex flex-col gap-0.5'>
      {sources.data.map((source) => (
        <SourceRow key={source.name} app={app} source={source} />
      ))}
    </ul>
  );
}

export function AppSources({
  app,
  onClose,
  open,
}: {
  app: AppPlace;
  onClose: () => void;
  open: boolean;
}) {
  return (
    <Dialog onOpenChange={(next) => !next && onClose()} open={open}>
      <DialogContent className='sm:max-w-md'>
        <DialogHeader>
          <DialogTitle>Live data</DialogTitle>
          <DialogDescription>
            The addresses you let Lab read for this app.
          </DialogDescription>
        </DialogHeader>
        <Sources app={app} />
      </DialogContent>
    </Dialog>
  );
}
