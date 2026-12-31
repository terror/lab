import { NoPreview } from '@/components/files/no-preview';
import { OfficePages } from '@/components/files/office-pages';
import { PdfPages } from '@/components/files/pdf-pages';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import type { DocumentKind } from '@/lib/data/documents';
import { uploadThumbnailUrl, uploadUrl } from '@/lib/data/uploads';
import { cn } from '@/lib/utils';
import { Download, FileText } from 'lucide-react';
import { useState } from 'react';

export function DocumentThumbnail({
  className,
  uploadId,
}: {
  className?: string;
  uploadId: string;
}) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <span className={className}>
        <FileText aria-hidden='true' className='size-5 text-muted-foreground' />
      </span>
    );
  }

  return (
    <img
      alt=''
      className={className}
      decoding='async'
      loading='lazy'
      onError={() => setFailed(true)}
      src={uploadThumbnailUrl(uploadId)}
    />
  );
}

const shapes: Record<DocumentKind, string> = {
  docx: 'h-44 w-36',
  pdf: 'h-44 w-36',
  pptx: 'h-36 w-64',
  xlsx: 'h-44 w-64',
};

export function DocumentCard({
  kind,
  name,
  uploadId,
}: {
  kind: DocumentKind;
  name: string;
  uploadId: string;
}) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        aria-label={`Open ${name}`}
        className={cn(
          'group relative max-w-full overflow-hidden rounded-card bg-muted text-left',
          shapes[kind]
        )}
        onClick={() => setOpen(true)}
        type='button'
      >
        <DocumentThumbnail
          className='flex size-full items-center justify-center bg-white object-cover object-top-left transition-transform duration-base group-hover:scale-102 motion-reduce:transition-none'
          uploadId={uploadId}
        />
        <span className='absolute top-2 right-2 rounded-md bg-background px-1.5 py-0.5 text-xs font-medium text-muted-foreground'>
          {kind.toUpperCase()}
        </span>
        <span className='absolute inset-x-0 bottom-0 truncate bg-linear-to-t from-black/70 px-3 pt-8 pb-2.5 text-sm font-medium text-white'>
          {name}
        </span>
      </button>
      <Dialog onOpenChange={setOpen} open={open}>
        <DialogContent className='sm:max-w-3xl'>
          <DialogHeader>
            <DialogTitle className='truncate pr-8'>{name}</DialogTitle>
          </DialogHeader>
          {open && kind === 'pdf' && <PdfPages url={uploadUrl(uploadId)} />}
          {open && kind !== 'pdf' && (
            <OfficePages
              fallback={<NoPreview />}
              name={name}
              uploadId={uploadId}
            />
          )}
          <DialogFooter>
            <Button asChild>
              <a download={name} href={uploadUrl(uploadId)}>
                <Download aria-hidden='true' />
                Download
              </a>
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
