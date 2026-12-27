import { ConfirmDialog } from '@/components/shared/confirm-dialog';
import { LoadError } from '@/components/shared/load-error';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { IconButton } from '@/components/ui/icon-button';
import { ListRow, ListSkeleton } from '@/components/ui/list-row';
import {
  useProjectFiles,
  useRemoveProjectFile,
} from '@/lib/data/project-files';
import { uploadUrl } from '@/lib/data/uploads';
import { emptyCopy } from '@/lib/feel/voice';
import { formatBytes } from '@/lib/format';
import { sharesDownloads } from '@/lib/native';
import { Trash2 } from 'lucide-react';
import { useState } from 'react';

type ProjectFile = NonNullable<
  ReturnType<typeof useProjectFiles>['data']
>[number];

function FileRow({
  file: { id, name, size, uploadId },
  projectId,
}: {
  file: ProjectFile;
  projectId: number;
}) {
  const remove = useRemoveProjectFile(projectId);

  const [confirming, setConfirming] = useState(false);

  const summary = (
    <span className='flex min-w-0 flex-col'>
      <span className='truncate'>{name}</span>
      <span className='text-muted-foreground'>{formatBytes(size)}</span>
    </span>
  );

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
            description='Lab won’t be able to read it in this project anymore. This can’t be undone.'
            onConfirm={() => remove.mutate(id)}
            onOpenChange={setConfirming}
            open={confirming}
            title={`Remove ${name}?`}
          />
        </>
      }
      asChild={uploadId !== null}
    >
      {uploadId === null ? (
        summary
      ) : (
        <a
          download={sharesDownloads() ? name : undefined}
          href={uploadUrl(uploadId)}
          rel='noreferrer'
          target='_blank'
        >
          {summary}
        </a>
      )}
    </ListRow>
  );
}

export function ProjectFiles({
  adding,
  onAdd,
  projectId,
}: {
  adding: boolean;
  onAdd: () => void;
  projectId: number;
}) {
  const files = useProjectFiles(projectId);

  if (files.isPending) {
    return <ListSkeleton />;
  }

  if (files.isLoadingError) {
    return <LoadError onRetry={() => files.refetch()} subject='files' />;
  }

  const add = (
    <Button disabled={adding} onClick={onAdd} size='sm' variant='outline'>
      {adding ? 'Adding…' : 'Add files'}
    </Button>
  );

  if (files.data?.length === 0) {
    return <EmptyState action={add} {...emptyCopy('projectFiles')} />;
  }

  return (
    <div className='flex flex-col items-start gap-4'>
      <ul className='flex flex-col gap-0.5 self-stretch px-3'>
        {files.data?.map((file) => (
          <FileRow key={file.id} file={file} projectId={projectId} />
        ))}
      </ul>
      {add}
    </div>
  );
}
