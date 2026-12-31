import type { AttachedFile, Attachment } from '@/lib/data/attachments';
import { notifyError } from '@/lib/feel/notify';
import { POINTER_LIMIT } from '@lab/protocol/lengths';
import { named } from '@lab/protocol/mentions';
import { type Pointer, splitAttachments } from '@lab/protocol/schemas';
import type { Dispatch, SetStateAction } from 'react';

export function draftPointers({
  attached,
  onAttachmentsChange,
  onDraftChange,
}: {
  attached: Attachment[];
  onAttachmentsChange: Dispatch<SetStateAction<Attachment[]>>;
  onDraftChange: (text: string) => void;
}) {
  const { files, pointers } = splitAttachments(attached);

  const changeFiles = (change: SetStateAction<AttachedFile[]>) =>
    onAttachmentsChange((current) => {
      const { files: given, pointers: kept } = splitAttachments(current);

      return [
        ...(typeof change === 'function' ? change(given) : change),
        ...kept,
      ];
    });

  const changeDraft = (text: string) => {
    onDraftChange(text);

    if (named(text, pointers).length < pointers.length) {
      onAttachmentsChange((current) => {
        const { files: kept, pointers: given } = splitAttachments(current);

        return [...kept, ...named(text, given)];
      });
    }
  };

  const point = (pointer: Pointer) => {
    const same = pointers.some(
      ({ id, kind, name }) =>
        id === pointer.id && kind === pointer.kind && name === pointer.name
    );

    if (same) {
      return;
    }

    if (pointers.length >= POINTER_LIMIT) {
      notifyError(`You can point at up to ${POINTER_LIMIT} things.`);
      return;
    }

    onAttachmentsChange((current) => [...current, pointer]);
  };

  return { changeDraft, changeFiles, files, point, pointers };
}
