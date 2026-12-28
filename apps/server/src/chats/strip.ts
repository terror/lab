import type { Op } from '@earendil-works/chord/delta';
import type {
  ConversationView,
  EntryRecord,
  InboxState,
} from '@earendil-works/pi-durable';
import { docKinds, inboxState } from '@lab/protocol/activity';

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

function attachedText(entry: Parameters<typeof messageData>[0]) {
  const data = messageData(entry);

  return data?.files.some(({ text }) => text !== undefined)
    ? { ...data, files: data.files.map(stripFile) }
    : undefined;
}

export function stripEntry(entry: EntryRecord): EntryRecord {
  const message = entry.model?.[0];

  if (!message) {
    return entry;
  }

  if (message.role === 'system') {
    const { content, role, timestamp } = message;

    return {
      ...entry,
      model: [{ content, role, timestamp }, ...(entry.model?.slice(1) ?? [])],
    };
  }

  const attached = attachedText(entry);

  const { content } = message;

  const pictured =
    typeof content !== 'string' && content.some(({ type }) => type === 'image');

  if (!attached && !pictured) {
    return entry;
  }

  return {
    ...entry,
    ...(attached && { data: attached }),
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

function stripQueued(item: InboxState['items'][number]) {
  if (item.mode === 'write' || !item.entry) {
    return item;
  }

  const attached = attachedText(item.entry);

  if (!attached) {
    return item;
  }

  return {
    ...item,
    content:
      typeof item.content === 'string'
        ? attached.text
        : item.content.map((part) =>
            part.type === 'text' ? { ...part, text: attached.text } : part
          ),
    entry: { ...item.entry, data: attached },
  };
}

function stripInbox({ items }: InboxState) {
  return { items: items.map(stripQueued) };
}

export function stripView(view: ConversationView): ConversationView {
  const inbox = inboxState(view);

  return {
    ...view,
    docs: {
      ...view.docs,
      ...(inbox && { [docKinds.inbox]: stripInbox(inbox) }),
    },
    entries: view.entries.map(stripEntry),
  };
}

const INBOX = `docs/${docKinds.inbox}`;

function stripOp(op: Op) {
  if (op[0] === 's' && op[1].join('/') === INBOX) {
    const [kind, path, inbox] = op;

    return [kind, path, stripInbox(inbox as unknown as InboxState)];
  }

  if (op[0] !== 'p') {
    return op;
  }

  const [kind, path, start, removed, added] = op;

  switch (path.join('/')) {
    case 'entries':
      return [
        kind,
        path,
        start,
        removed,
        (added as unknown as EntryRecord[]).map(stripEntry),
      ];
    case `${INBOX}/items`:
      return [
        kind,
        path,
        start,
        removed,
        (added as unknown as InboxState['items']).map(stripQueued),
      ];
    default:
      return op;
  }
}

export function stripOps(ops: readonly Op[]) {
  return JSON.stringify(ops.map(stripOp));
}
