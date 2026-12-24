import { ConfirmDialog } from '@/components/shared/confirm-dialog';
import { ErrorMessage } from '@/components/shared/error-message';
import { Button } from '@/components/ui/button';
import { IconButton } from '@/components/ui/icon-button';
import { ListRow } from '@/components/ui/list-row';
import { SectionHeading } from '@/components/ui/section-heading';
import {
  useAddProjectFiles,
  useProjectFiles,
  useRemoveProjectFile,
} from '@/lib/data/project-files';
import { uploadUrl } from '@/lib/data/uploads';
import { formatBytes } from '@/lib/format';
import { Trash2 } from 'lucide-react';
import { useRef, useState } from 'react';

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
        <a href={uploadUrl(uploadId)} rel='noreferrer' target='_blank'>
          {summary}
        </a>
      )}
    </ListRow>
  );
}

export function ProjectFiles({ projectId }: { projectId: number }) {
  const files = useProjectFiles(projectId);
  const add = useAddProjectFiles(projectId);
  const input = useRef<HTMLInputElement>(null);

  if (!files.data) {
    return null;
  }

  return (
    <section className='flex flex-col gap-1'>
      <SectionHeading
        actions={
          <Button
            aria-label='Add files'
            disabled={add.isPending}
            onClick={() => input.current?.click()}
            size='sm'
            variant='quiet'
          >
            {add.isPending ? 'Adding…' : 'Add'}
          </Button>
        }
      >
        Files
      </SectionHeading>
      <input
        aria-label='Project files'
        className='hidden'
        multiple
        onChange={(event) => {
          const chosen = [...(event.target.files ?? [])];

          if (chosen.length > 0) {
            add.mutate(chosen);
          }

          event.target.value = '';
        }}
        ref={input}
        type='file'
      />
      {files.data.length === 0 && (
        <p className='text-sm text-muted-foreground'>
          Add documents Lab can read in every chat here.
        </p>
      )}
      <ul className='flex flex-col gap-0.5'>
        {files.data.map((file) => (
          <FileRow key={file.id} file={file} projectId={projectId} />
        ))}
      </ul>
      {add.error && <ErrorMessage>{add.error.message}</ErrorMessage>}
    </section>
  );
}
