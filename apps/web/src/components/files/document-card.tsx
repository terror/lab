import { FileDialog } from '@/components/files/file-dialog';
import { NoPreview } from '@/components/files/no-preview';
import { OfficePages } from '@/components/files/office-pages';
import { PdfPages } from '@/components/files/pdf-pages';
import { Button } from '@/components/ui/button';
import { ToolConversation } from '@/lib/chat/tool-history';
import { useEditedDocument } from '@/lib/data/chat-documents';
import type { DocumentKind } from '@/lib/data/documents';
import { uploadThumbnailUrl, uploadUrl } from '@/lib/data/uploads';
import { cn } from '@/lib/utils';
import { Link } from '@tanstack/react-router';
import { FileText, Pencil } from 'lucide-react';
import { useContext, useState } from 'react';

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

function EditDocument({
  conversationId,
  sent,
  uploadId,
}: {
  conversationId: number;
  sent: boolean;
  uploadId: string;
}) {
  if (!sent) {
    return (
      <p className='mr-auto self-center text-muted-foreground'>
        You can edit this file once Lab gets to the message.
      </p>
    );
  }

  return (
    <Button asChild variant='outline'>
      <Link
        params={{ conversationId, uploadId }}
        to='/documents/$conversationId/$uploadId'
      >
        <Pencil aria-hidden='true' />
        Edit
      </Link>
    </Button>
  );
}

export function DocumentCard({
  kind,
  name,
  sent = true,
  uploadId,
}: {
  kind: DocumentKind;
  name: string;
  sent?: boolean;
  uploadId: string;
}) {
  const [open, setOpen] = useState(false);

  const conversationId = useContext(ToolConversation);

  const edited = useEditedDocument(
    kind === 'pdf' ? undefined : conversationId,
    uploadId
  );

  const shown = edited?.uploadId ?? uploadId;

  return (
    <>
      <button
        aria-label={`Open ${name}`}
        className={cn(
          'group relative max-w-full overflow-hidden rounded-card bg-muted text-left ring-1 ring-foreground/10',
          shapes[kind]
        )}
        onClick={() => setOpen(true)}
        type='button'
      >
        <DocumentThumbnail
          key={shown}
          className='flex size-full items-center justify-center bg-white object-cover object-top-left transition-transform duration-base group-hover:scale-102 motion-reduce:transition-none'
          uploadId={shown}
        />
        <span className='absolute top-2 right-2 rounded-md bg-background px-1.5 py-0.5 text-xs font-medium text-muted-foreground'>
          {kind.toUpperCase()}
        </span>
        <span className='absolute inset-x-0 bottom-0 truncate bg-linear-to-t from-black/70 px-3 pt-8 pb-2.5 text-sm font-medium text-white'>
          {name}
        </span>
      </button>
      <FileDialog
        action={
          kind !== 'pdf' &&
          conversationId !== undefined && (
            <EditDocument
              conversationId={conversationId}
              sent={sent}
              uploadId={uploadId}
            />
          )
        }
        name={name}
        onOpenChange={setOpen}
        open={open}
        uploadId={shown}
      >
        {kind === 'pdf' ? (
          <PdfPages url={uploadUrl(shown)} />
        ) : (
          <OfficePages
            key={shown}
            fallback={<NoPreview />}
            name={name}
            uploadId={shown}
          />
        )}
      </FileDialog>
    </>
  );
}
