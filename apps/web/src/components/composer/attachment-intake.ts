import { textLimit, tooManyPages } from '@/lib/data/attachment-limits';
import {
  type Attachment,
  readAttachment,
  readLibraryItem,
} from '@/lib/data/attachments';
import type { LibraryItem } from '@/lib/data/library';
import {
  type ModelChoice,
  modelsQueryOptions,
  sameModel,
} from '@/lib/data/models';
import { notify, notifyError } from '@/lib/feel/notify';
import type { ReadProgress } from '@/lib/pdf';
import { ATTACHMENT_LIMIT } from '@lab/protocol/lengths';
import { useQuery } from '@tanstack/react-query';
import {
  useEffect,
  useRef,
  useState,
  type ClipboardEvent,
  type Dispatch,
  type SetStateAction,
} from 'react';

export const attachmentLimitMessage = `You can attach up to ${ATTACHMENT_LIMIT} files.`;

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

export type Reading = { id: number; name: string; progress?: ReadProgress };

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

  const [reading, setReading] = useState<Reading[]>([]);

  const nextId = useRef(0);

  const latest = useRef(attachments);

  useEffect(() => {
    latest.current = attachments;
  }, [attachments]);

  const room = ATTACHMENT_LIMIT - attachments.length;

  const attach = async <T extends { name: string }>(
    sources: T[],
    read: (
      source: T,
      onProgress: (progress: ReadProgress) => void
    ) => Promise<Attachment[]>
  ) => {
    const started = sources.slice(0, room).map((source) => {
      nextId.current += 1;

      return { id: nextId.current, source };
    });

    const ids = new Set(started.map(({ id }) => id));

    setReading((current) => [
      ...current,
      ...started.map(({ id, source }) => ({ id, name: source.name })),
    ]);

    const results = await Promise.allSettled(
      started.map(async ({ id, source }): Promise<Group> => ({
        attachments: await read(source, (progress) =>
          setReading((current) =>
            current.map((file) =>
              file.id === id ? { ...file, progress } : file
            )
          )
        ),
        name: source.name,
      }))
    );

    setReading((current) => current.filter(({ id }) => !ids.has(id)));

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
    attach(files, (file, onProgress) =>
      readAttachment(file, limit, onProgress)
    );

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
      attach(items, (item, onProgress) =>
        readLibraryItem(item, limit, onProgress)
      ),
    attached: new Set(
      attachments.flatMap(({ libraryId }) =>
        libraryId === undefined ? [] : [libraryId]
      )
    ),
    onPaste,
    reading,
    ready: catalog !== undefined,
    room,
  };
}
