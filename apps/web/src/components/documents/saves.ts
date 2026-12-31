import type { EditorHandle, SaveReport } from '@/components/documents/editor';
import { type SavedVersion, saveChatDocument } from '@/lib/data/chat-documents';
import { hasStatus } from '@/lib/data/client';
import { notify } from '@/lib/feel/notify';
import { type OfficeKind, losses } from '@/lib/office/losses';
import { inOrder } from '@/lib/office/order';
import { useRef } from 'react';

const SESSION_MS = 30 * 60_000;

const NOTICE_MS = 20_000;

export type SaveState =
  | 'clean'
  | 'conflict'
  | 'failed'
  | 'saved'
  | 'saving'
  | 'unsaved';

type Held = SavedVersion & { content: Blob; id: string | null };

const names = new Intl.ListFormat('en');

function warn(lost: string[], version: number) {
  notify(
    `Saving left out ${names.format(lost)} that was in this file. If you didn’t remove it, version ${version} still has it.`,
    { duration: NOTICE_MS }
  );
}

export function useSaves({
  conversationId,
  kind,
  onSaved,
  onState,
  original,
  start,
}: {
  conversationId: number;
  kind: OfficeKind;
  onSaved: (saved: SavedVersion) => void;
  onState: (state: SaveState) => void;
  original: string;
  start: Held;
}) {
  const editor = useRef<EditorHandle>(null);
  const held = useRef(Promise.resolve(start));
  const edits = useRef({ made: 0, saved: 0 });
  const latest = useRef(start.content);
  const session = useRef({ at: 0, id: '' });
  const told = useRef(false);

  const ordered = async (content: Blob) =>
    kind === 'docx' ? inOrder(content) : content;

  const store = async (before: Held, edited: Blob, dropped: boolean) => {
    const content = await ordered(edited);

    const now = Date.now();

    session.current = {
      at: now,
      id:
        now - session.current.at < SESSION_MS
          ? session.current.id
          : crypto.randomUUID(),
    };

    const lost = [
      ...(await losses(kind, before.content, content)),
      ...(dropped ? ['part of its structure'] : []),
    ];

    const saved = await saveChatDocument({
      apart: lost.length > 0,
      base: before.uploadId,
      content,
      conversationId,
      id: before.id,
      original,
      session: session.current.id,
    });

    if (lost.length > 0) {
      warn(lost, before.version);
    }

    return { ...saved, content };
  };

  const onSave = (content: Blob, { dropped, unformatted }: SaveReport) => {
    const { made } = edits.current;

    latest.current = content;

    if (unformatted && !told.current) {
      told.current = true;

      notify(
        'Some text with links, fields or pictures in it kept its old formatting.'
      );
    }

    onState('saving');

    held.current = held.current.then(async (before) => {
      try {
        const saved = await store(before, content, dropped);

        edits.current.saved = made;

        onSaved(saved);
        onState(edits.current.made === made ? 'saved' : 'unsaved');

        return saved;
      } catch (error) {
        onState(hasStatus(error, 409) ? 'conflict' : 'failed');

        return before;
      }
    });
  };

  const pending = () => edits.current.made > edits.current.saved;

  const flush = async () => {
    await editor.current?.commit().catch(() => undefined);

    if (pending()) {
      await editor.current?.save().catch(() => undefined);
    }

    const kept = await held.current;

    return pending() ? undefined : kept;
  };

  return {
    copy: async () => {
      await editor.current?.save().catch(() => undefined);

      return ordered(latest.current);
    },
    editor,
    flush,
    onChange: () => {
      edits.current.made += 1;
      onState('unsaved');
    },
    onSave,
  };
}
