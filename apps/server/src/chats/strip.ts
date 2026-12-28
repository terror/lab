import type { Op } from '@earendil-works/chord/delta';
import type { ConversationView, EntryRecord } from '@earendil-works/pi-durable';

import { type MessageData, messageData } from './message-entry';

type Part = { data?: string; text?: string; type: string };

function stripPart(part: Part, text: string | undefined): Part {
  switch (part.type) {
    case 'image':
      return { ...part, data: '' };
    case 'text':
      return text === undefined ? part : { ...part, text };
    default:
      return part;
  }
}

function stripFile({ name, type, uploadId }: MessageData['files'][number]) {
  return { name, type, ...(uploadId && { uploadId }) };
}

export function stripEntry(entry: EntryRecord): EntryRecord {
  const message = entry.model?.[0];

  if (!message) {
    return entry;
  }

  const data = messageData(entry);

  const attached = data?.files.some(({ text }) => text !== undefined)
    ? data
    : undefined;

  const { content } = message;

  const pictured =
    typeof content !== 'string' && content.some(({ type }) => type === 'image');

  if (!attached && !pictured) {
    return entry;
  }

  return {
    ...entry,
    ...(attached && {
      data: { ...attached, files: attached.files.map(stripFile) },
    }),
    model: [
      {
        ...message,
        content:
          typeof content === 'string'
            ? (attached?.text ?? content)
            : content.map((part) => stripPart(part, attached?.text)),
      },
      ...(entry.model?.slice(1) ?? []),
    ] as EntryRecord['model'],
  };
}

export function stripView(view: ConversationView): ConversationView {
  return { ...view, entries: view.entries.map(stripEntry) };
}

function stripOp(op: Op) {
  if (op[0] !== 'p' || op[1][0] !== 'entries') {
    return op;
  }

  const [kind, path, start, removed, added] = op;

  const entries = added as unknown as EntryRecord[];

  return [kind, path, start, removed, entries.map(stripEntry)];
}

export function stripOps(ops: readonly Op[]) {
  return JSON.stringify(ops.map(stripOp));
}
