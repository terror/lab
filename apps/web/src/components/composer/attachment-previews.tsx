import { DocumentThumbnail } from '@/components/files/document-card';
import { IconButton } from '@/components/ui/icon-button';
import { imageSource } from '@/lib/data/attachment-images';
import type { Attachment } from '@/lib/data/attachments';
import { assertNever } from '@lab/protocol/assert';
import { FileText, X } from 'lucide-react';
import type { Dispatch, SetStateAction } from 'react';

function AttachmentContent({ attachment }: { attachment: Attachment }) {
  switch (attachment.type) {
    case 'file':
      return attachment.uploadId ? (
        <div className='flex h-16 max-w-56 items-center gap-3 overflow-hidden rounded-xl border pr-3 text-sm'>
          <DocumentThumbnail
            className='flex h-full w-12 shrink-0 items-center justify-center border-r bg-white object-cover object-top'
            uploadId={attachment.uploadId}
          />
          <span className='truncate'>{attachment.name}</span>
        </div>
      ) : (
        <div className='flex h-16 max-w-48 items-center gap-2 rounded-xl border px-3 text-sm'>
          <FileText aria-hidden='true' className='size-4 shrink-0' />
          <span className='truncate'>{attachment.name}</span>
        </div>
      );
    case 'image':
      return (
        <img
          alt={attachment.name}
          className='size-16 rounded-xl border object-cover'
          src={imageSource(attachment)}
        />
      );
    default:
      return assertNever(attachment);
  }
}

function AttachmentPreview({
  attachment,
  onRemove,
}: {
  attachment: Attachment;
  onRemove: () => void;
}) {
  return (
    <div className='group relative'>
      <AttachmentContent attachment={attachment} />
      <IconButton
        className='absolute -top-2 -right-2 rounded-full shadow-xs'
        label={`Remove ${attachment.name}`}
        onClick={({ currentTarget }) => {
          if (document.activeElement === currentTarget) {
            currentTarget.form?.querySelector('textarea')?.focus();
          }

          onRemove();
        }}
        size='icon-xs'
        tip='Remove'
        variant='secondary'
      >
        <X aria-hidden='true' />
      </IconButton>
    </div>
  );
}

export function AttachmentPreviews({
  attachments,
  onAttachmentsChange,
}: {
  attachments: Attachment[];
  onAttachmentsChange: Dispatch<SetStateAction<Attachment[]>>;
}) {
  if (attachments.length === 0) {
    return null;
  }

  return (
    <div className='flex flex-wrap gap-2 px-4 pt-4'>
      {attachments.map((attachment, index) => (
        <AttachmentPreview
          key={`${attachment.name}-${index}`}
          attachment={attachment}
          onRemove={() =>
            onAttachmentsChange(
              attachments.filter((_, other) => other !== index)
            )
          }
        />
      ))}
    </div>
  );
}
