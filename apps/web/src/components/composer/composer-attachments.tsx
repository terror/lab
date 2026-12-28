import { DocumentThumbnail } from '@/components/files/document-card';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { IconButton } from '@/components/ui/icon-button';
import { ListRow } from '@/components/ui/list-row';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet';
import {
  type Attachment,
  imageSource,
  readAttachment,
  readLibraryItem,
  textLimit,
  tooManyPages,
} from '@/lib/data/attachments';
import type { LibraryItem } from '@/lib/data/library';
import {
  type ModelChoice,
  modelsQueryOptions,
  sameModel,
} from '@/lib/data/models';
import { notify, notifyError } from '@/lib/feel/notify';
import { usePhone } from '@/lib/media';
import { assertNever } from '@lab/server/assert';
import { ATTACHMENT_LIMIT } from '@lab/server/lengths';
import { useQuery } from '@tanstack/react-query';
import {
  FileText,
  LibraryBig,
  type LucideIcon,
  Paperclip,
  Plus,
  SendHorizontal,
  X,
} from 'lucide-react';
import {
  lazy,
  Suspense,
  useEffect,
  useRef,
  useState,
  type ClipboardEvent,
  type Dispatch,
  type SetStateAction,
} from 'react';

export const attachmentLimitMessage = `You can attach up to ${ATTACHMENT_LIMIT} files.`;

const LibraryPicker = lazy(async () => ({
  default: (await import('@/components/library/library-picker')).LibraryPicker,
}));

function pastedText(data: DataTransfer, files: File[]) {
  const lines = data
    .getData('text/plain')
    .trim()
    .split(/[\r\n]+/);

  return (
    lines[0] !== '' &&
    files.every(({ type }) => type.startsWith('image/')) &&
    !lines.every((line) => files.some(({ name }) => line.endsWith(name)))
  );
}

type Group = { attachments: Attachment[]; name: string };

function addGroups(current: Attachment[], groups: Group[]) {
  return groups.reduce(
    (all, { attachments }) =>
      all.length + attachments.length > ATTACHMENT_LIMIT
        ? all
        : [...all, ...attachments],
    current
  );
}

function intakeError(
  left: Group[],
  crowded: boolean,
  failed: PromiseRejectedResult | undefined
) {
  const scan = left.find((group) => group.attachments.length > 1);

  if (scan) {
    return tooManyPages(scan.name, scan.attachments.length);
  }

  if (crowded || left.length > 0) {
    return attachmentLimitMessage;
  }

  return (
    failed &&
    String(
      failed.reason instanceof Error ? failed.reason.message : failed.reason
    )
  );
}

export function useAttachmentIntake({
  attachments,
  model,
  onAttachmentsChange,
}: {
  attachments: Attachment[];
  model: ModelChoice | undefined;
  onAttachmentsChange: Dispatch<SetStateAction<Attachment[]>>;
}) {
  const catalog = useQuery(modelsQueryOptions).data?.models;

  const limit = textLimit(
    catalog?.find((candidate) => sameModel(candidate, model))
  );

  const [reading, setReading] = useState(0);

  const latest = useRef(attachments);

  useEffect(() => {
    latest.current = attachments;
  }, [attachments]);

  const room = ATTACHMENT_LIMIT - attachments.length;

  const attach = async <T extends { name: string }>(
    sources: T[],
    read: (source: T) => Promise<Attachment[]>
  ) => {
    setReading((count) => count + 1);

    const results = await Promise.allSettled(
      sources.slice(0, room).map(async (source): Promise<Group> => ({
        attachments: await read(source),
        name: source.name,
      }))
    );

    setReading((count) => count - 1);

    const added = results.flatMap((result) =>
      result.status === 'fulfilled' ? [result.value] : []
    );

    const failed = results.find((result) => result.status === 'rejected');

    const kept = addGroups(latest.current, added);

    const left = added.filter(({ attachments: [first] }) =>
      kept.every((attachment) => attachment !== first)
    );

    const message = intakeError(left, sources.length > room, failed);

    if (message) {
      notifyError(message);
    }

    onAttachmentsChange((current) => addGroups(current, added));
  };

  const addFiles = (files: File[]) =>
    attach(files, (file) => readAttachment(file, limit));

  const onPaste = (event: ClipboardEvent<HTMLTextAreaElement>) => {
    const files = [...event.clipboardData.files];

    if (files.length === 0) {
      return;
    }

    if (pastedText(event.clipboardData, files)) {
      notify('Pasted the text.', {
        action: {
          label: files.length === 1 ? 'Attach image' : 'Attach images',
          onClick: () => void addFiles(files),
        },
      });

      return;
    }

    event.preventDefault();
    void addFiles(files);
  };

  return {
    addFiles,
    addItems: (items: LibraryItem[]) =>
      attach(items, (item) => readLibraryItem(item, limit)),
    attached: new Set(
      attachments.flatMap(({ libraryId }) =>
        libraryId === undefined ? [] : [libraryId]
      )
    ),
    onPaste,
    reading: reading > 0,
    ready: catalog !== undefined,
    room,
  };
}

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

type Source = { icon: LucideIcon; label: string; run: () => void };

type Background = { disabled: boolean; run: () => void };

function SheetAction({
  disabled,
  icon: Icon,
  label,
  run,
}: Source & { disabled: boolean }) {
  return (
    <ListRow asChild>
      <button
        className='disabled:pointer-events-none disabled:opacity-50'
        disabled={disabled}
        onClick={run}
        type='button'
      >
        <Icon aria-hidden='true' className='size-4 text-muted-foreground' />
        {label}
      </button>
    </ListRow>
  );
}

function SourceMenu({
  background,
  full,
  onCloseAutoFocus,
  sources,
}: {
  background: Background | undefined;
  full: boolean;
  onCloseAutoFocus: (event: Event) => void;
  sources: Source[];
}) {
  const phone = usePhone();
  const [open, setOpen] = useState(false);

  const trigger = (
    <IconButton
      className='rounded-full'
      disabled={full && !background}
      label='Add photos and files'
    >
      <Plus aria-hidden='true' />
    </IconButton>
  );

  const choose = (run: () => void) => () => {
    setOpen(false);
    run();
  };

  if (!phone) {
    return (
      <DropdownMenu>
        <DropdownMenuTrigger asChild>{trigger}</DropdownMenuTrigger>
        <DropdownMenuContent
          align='start'
          onCloseAutoFocus={onCloseAutoFocus}
          side='top'
        >
          {sources.map(({ icon: Icon, label, run }) => (
            <DropdownMenuItem key={label} disabled={full} onSelect={run}>
              <Icon aria-hidden='true' />
              {label}
            </DropdownMenuItem>
          ))}
          {background && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                disabled={background.disabled}
                onSelect={background.run}
              >
                <SendHorizontal aria-hidden='true' />
                Start in background
                <DropdownMenuShortcut>⌥↵</DropdownMenuShortcut>
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    );
  }

  return (
    <Sheet onOpenChange={setOpen} open={open}>
      <SheetTrigger asChild>{trigger}</SheetTrigger>
      <SheetContent
        className='gap-0 rounded-t-dialog'
        onCloseAutoFocus={onCloseAutoFocus}
        showCloseButton={false}
        side='bottom'
      >
        <SheetHeader className='pb-2'>
          <SheetTitle>Add to your message</SheetTitle>
          <SheetDescription className='sr-only'>
            Add photos and files
          </SheetDescription>
        </SheetHeader>
        <ul className='px-4 pb-4'>
          {sources.map(({ icon, label, run }) => (
            <SheetAction
              key={label}
              disabled={full}
              icon={icon}
              label={label}
              run={choose(run)}
            />
          ))}
          {background && (
            <>
              <li aria-hidden='true' className='my-1 h-px bg-border' />
              <SheetAction
                disabled={background.disabled}
                icon={SendHorizontal}
                label='Start in background'
                run={choose(background.run)}
              />
            </>
          )}
        </ul>
      </SheetContent>
    </Sheet>
  );
}

export function AttachMenu({
  background,
  intake,
}: {
  background?: Background;
  intake: ReturnType<typeof useAttachmentIntake>;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [picking, setPicking] = useState(false);
  const [pickerOpened, setPickerOpened] = useState(false);
  const openingPicker = useRef(false);

  const openPicker = () => {
    openingPicker.current = true;
    setPickerOpened(true);
    setPicking(true);
  };

  const addFromLibrary = async (items: LibraryItem[]) => {
    await intake.addItems(items);
    setPicking(false);
  };

  return (
    <>
      <input
        className='hidden'
        multiple
        onChange={(event) => {
          void intake.addFiles([...(event.target.files ?? [])]);
          event.target.value = '';
        }}
        ref={input}
        type='file'
      />
      <SourceMenu
        background={background}
        full={intake.room <= 0}
        onCloseAutoFocus={(event) => {
          if (openingPicker.current) {
            openingPicker.current = false;
            event.preventDefault();
          }
        }}
        sources={[
          {
            icon: Paperclip,
            label: 'Add photos and files',
            run: () => input.current?.click(),
          },
          { icon: LibraryBig, label: 'Add from library', run: openPicker },
        ]}
      />
      {pickerOpened && (
        <Suspense fallback={null}>
          <LibraryPicker
            attached={intake.attached}
            limit={intake.room}
            onAdd={addFromLibrary}
            onOpenChange={setPicking}
            open={picking}
          />
        </Suspense>
      )}
    </>
  );
}
