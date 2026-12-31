import {
  type AttachedFile,
  fromWeb,
  readAttachment,
  readLibraryItem,
} from '@/lib/data/attachments';
import type { DraftId } from '@/lib/data/drafts';
import type { LibraryItem } from '@/lib/data/library';
import {
  type ModelChoice,
  modelsQueryOptions,
  sameModel,
} from '@/lib/data/models';
import { useMoment } from '@/lib/feel/moment';
import { moments } from '@/lib/feel/moments';
import { notify, notifyError } from '@/lib/feel/notify';
import { textLimit, tooManyPages } from '@/lib/files/attachment-limits';
import type { ReadProgress } from '@/lib/files/pdf';
import { useUnsent } from '@/lib/storage';
import { ATTACHMENT_LIMIT } from '@lab/protocol/lengths';
import { useQuery } from '@tanstack/react-query';
import {
  useEffect,
  useRef,
  type ClipboardEvent,
  type Dispatch,
  type SetStateAction,
} from 'react';

export const attachmentLimitMessage = `You can attach up to ${ATTACHMENT_LIMIT} files.`;

const SHOWN = 1500;

const POUR = 600;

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

export type Reading = { id: number; name: string } & (
  | { attachments: AttachedFile[]; kind: 'attached'; pour: number }
  | { kind: 'reading'; libraryId?: number; progress?: ReadProgress }
);

const noReading: Reading[] = [];

let lastId = 0;

type Group = { attachments: AttachedFile[]; name: string };

function addGroups(current: AttachedFile[], groups: Group[]) {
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
  draftId,
  model,
  onAttachmentsChange,
}: {
  attachments: AttachedFile[];
  draftId: DraftId;
  model: ModelChoice | undefined;
  onAttachmentsChange: Dispatch<SetStateAction<AttachedFile[]>>;
}) {
  const catalog = useQuery(modelsQueryOptions).data?.models;

  const limit = textLimit(
    catalog?.find((candidate) => sameModel(candidate, model))
  );

  const [reading, setReading] = useUnsent({
    empty: noReading,
    name: `reading:${draftId}`,
  });

  const pours = useMoment('file.read').on;

  const latest = useRef(attachments);

  useEffect(() => {
    latest.current = attachments;
  }, [attachments]);

  const roomWithout = (items: LibraryItem[]) =>
    ATTACHMENT_LIMIT -
    attachments.filter(({ libraryId }) =>
      items.every(({ id }) => id !== libraryId)
    ).length;

  const room = roomWithout([]);

  const attach = async <T extends { id?: number; name: string }>(
    sources: T[],
    space: number,
    read: (
      source: T,
      onProgress: (progress: ReadProgress) => void
    ) => Promise<AttachedFile[]>
  ) => {
    const started = sources.slice(0, Math.max(0, space)).map((source) => {
      lastId += 1;

      return { id: lastId, source };
    });

    const ids = new Set(started.map(({ id }) => id));

    const began = performance.now();

    setReading((current) => [
      ...current,
      ...started.map(({ id, source }) => ({
        id,
        kind: 'reading' as const,
        libraryId: source.id,
        name: source.name,
      })),
    ]);

    const results = await Promise.allSettled(
      started.map(async ({ id, source }): Promise<Group & { id: number }> => ({
        attachments: await read(source, (progress) => {
          if (performance.now() - began < moments['drop.swallow'].ms) {
            return;
          }

          setReading((current) =>
            current.map((file) =>
              file.id === id && file.kind === 'reading'
                ? { ...file, progress }
                : file
            )
          );
        }),
        id,
        name: source.name,
      }))
    );

    const added = results.flatMap((result) =>
      result.status === 'fulfilled' ? [result.value] : []
    );

    const failed = results.find((result) => result.status === 'rejected');

    const kept = addGroups(latest.current, added);

    const left = added.filter(({ attachments: [first] }) =>
      kept.every((attachment) => attachment !== first)
    );

    const pour = Math.max(POUR, SHOWN - (performance.now() - began));

    const poured = new Map<number, Reading>(
      added
        .filter((group) => pours && !left.includes(group))
        .map((group) => [group.id, { ...group, kind: 'attached', pour }])
    );

    setReading((current) =>
      current.flatMap((file) => {
        if (!ids.has(file.id)) {
          return [file];
        }

        const attached = poured.get(file.id);

        return attached ? [attached] : [];
      })
    );

    setTimeout(
      () => setReading((current) => current.filter(({ id }) => !ids.has(id))),
      pour
    );

    const message = intakeError(left, sources.length > space, failed);

    if (message) {
      notifyError(message);
    }

    onAttachmentsChange((current) => addGroups(current, added));
  };

  const addFiles = (files: File[], source?: string) =>
    attach(files, room, async (file, onProgress) => {
      const read = await readAttachment(file, limit, onProgress, room);

      return source === undefined
        ? read
        : read.map((attachment) => fromWeb(attachment, source));
    });

  const addItems = (items: LibraryItem[], space = room) =>
    attach(items, space, (item, onProgress) =>
      readLibraryItem(item, limit, onProgress, space)
    );

  const attached = new Set(
    attachments.flatMap(({ libraryId }) =>
      libraryId === undefined ? [] : [libraryId]
    )
  );

  const loading = new Set(
    reading.flatMap((file) =>
      file.kind === 'reading' && file.libraryId !== undefined
        ? [file.libraryId]
        : []
    )
  );

  const chosen = new Set([...attached, ...loading]);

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
    addItems,
    attached,
    chosen,
    onPaste,
    reading,
    toggleItems: (items: LibraryItem[]) => {
      const removed = items.filter(({ id }) => attached.has(id));
      const added = items.filter(({ id }) => !chosen.has(id));

      if (removed.length > 0) {
        onAttachmentsChange((current) =>
          current.filter(({ libraryId }) =>
            removed.every(({ id }) => id !== libraryId)
          )
        );
      }

      if (added.length > 0) {
        void addItems(added, roomWithout(items));
      }
    },
    waiting: reading.some(({ kind }) => kind === 'reading'),
    room,
    roomWithout,
  };
}
