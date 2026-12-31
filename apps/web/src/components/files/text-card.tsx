import { FileDialog } from '@/components/files/file-dialog';
import { FileLoadError } from '@/components/files/file-load-error';
import { TextFile } from '@/components/files/text-file';
import { Skeleton } from '@/components/ui/skeleton';
import { uploadTextQueryOptions } from '@/lib/data/text-files';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';

const EXCERPT = 600;

function Contents({ name, uploadId }: { name: string; uploadId: string }) {
  const text = useQuery(uploadTextQueryOptions(uploadId));

  if (text.isPending) {
    return <Skeleton className='h-48 rounded-xl' />;
  }

  if (text.isLoadingError) {
    return <FileLoadError error={text.error} onRetry={() => text.refetch()} />;
  }

  return <TextFile name={name} text={text.data} />;
}

export function TextCard({
  name,
  uploadId,
}: {
  name: string;
  uploadId: string;
}) {
  const [open, setOpen] = useState(false);

  const text = useQuery(uploadTextQueryOptions(uploadId));

  return (
    <>
      <button
        aria-label={`Open ${name}`}
        className='flex h-36 w-64 max-w-full flex-col gap-2 overflow-hidden rounded-card bg-muted p-3 text-left transition-colors hover:bg-accent'
        onClick={() => setOpen(true)}
        type='button'
      >
        <span className='min-h-0 flex-1 overflow-hidden font-mono text-xs/relaxed wrap-break-word whitespace-pre-wrap text-muted-foreground'>
          {text.data?.slice(0, EXCERPT)}
        </span>
        <span className='w-full truncate text-sm font-medium'>{name}</span>
      </button>
      <FileDialog
        name={name}
        onOpenChange={setOpen}
        open={open}
        uploadId={uploadId}
      >
        <Contents name={name} uploadId={uploadId} />
      </FileDialog>
    </>
  );
}
