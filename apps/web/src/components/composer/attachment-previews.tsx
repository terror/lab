import type { Reading } from '@/components/composer/attachment-intake';
import { DocumentThumbnail } from '@/components/files/document-card';
import { IconButton } from '@/components/ui/icon-button';
import { ReadingFlask } from '@/components/ui/reading-flask';
import type { AttachedFile } from '@/lib/data/attachments';
import { imageSource } from '@/lib/files/attachment-images';
import { assertNever } from '@lab/protocol/assert';
import { FileText, X } from 'lucide-react';
import type { Dispatch, SetStateAction } from 'react';

function AttachmentContent({ attachment }: { attachment: AttachedFile }) {
  switch (attachment.type) {
    case 'file':
      return attachment.uploadId ? (
        <div className='flex h-16 max-w-56 items-center gap-3 overflow-hidden rounded-xl border pr-3 text-sm'>
          <DocumentThumbnail
            className='flex h-full w-12 shrink-0 items-center justify-center border-r bg-white object-cover object-top-left'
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
  attachment: AttachedFile;
  onRemove: () => void;
}) {
  return (
    <div className='group relative phone:shrink-0'>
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

function readingState(file: Reading): {
  pour?: number;
  status: string;
  value?: number;
} {
  switch (file.kind) {
    case 'attached':
      return { pour: file.pour, status: 'Ready', value: 1 };
    case 'reading': {
      if (!file.progress) {
        return { status: 'Reading…' };
      }

      const { done, total } = file.progress;

      return {
        status: done < total ? `Page ${done} of ${total}` : 'Finishing…',
        value: done / total,
      };
    }
    default:
      return assertNever(file);
  }
}

function ReadingPreview({ file }: { file: Reading }) {
  const { pour, status, value } = readingState(file);

  return (
    <div className='flex h-16 max-w-56 items-center gap-3 overflow-hidden rounded-xl border px-3 text-sm phone:shrink-0'>
      <ReadingFlask
        label={`Reading ${file.name}`}
        pour={pour}
        value={value}
        valueText={status}
      />
      <span aria-hidden='true' className='flex min-w-0 flex-col'>
        <span className='truncate'>{file.name}</span>
        <span className='truncate text-xs text-muted-foreground tabular-nums'>
          {status}
        </span>
      </span>
    </div>
  );
}

export function AttachmentPreviews({
  attachments,
  onAttachmentsChange,
  reading,
}: {
  attachments: AttachedFile[];
  onAttachmentsChange: Dispatch<SetStateAction<AttachedFile[]>>;
  reading: Reading[];
}) {
  const pouring = new Set(
    reading.flatMap((file) =>
      file.kind === 'attached' ? file.attachments : []
    )
  );

  const shown = reading.filter(
    (file) =>
      file.kind === 'reading' ||
      file.attachments.some((attachment) => attachments.includes(attachment))
  );

  if (attachments.length === 0 && shown.length === 0) {
    return null;
  }

  return (
    <div className='flex flex-wrap gap-2 px-4 pt-4 phone:flex-nowrap phone:overflow-x-auto'>
      {attachments.map(
        (attachment, index) =>
          !pouring.has(attachment) && (
            <AttachmentPreview
              key={`${attachment.name}-${index}`}
              attachment={attachment}
              onRemove={() =>
                onAttachmentsChange(
                  attachments.filter((_, other) => other !== index)
                )
              }
            />
          )
      )}
      {shown.map((file) => (
        <ReadingPreview key={file.id} file={file} />
      ))}
    </div>
  );
}
