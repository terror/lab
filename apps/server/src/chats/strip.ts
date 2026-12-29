import type { Op } from '@earendil-works/chord/delta';
import type { JsonValue } from '@earendil-works/chord/json';
import type {
  ConversationView,
  EntryRecord,
  InboxItem,
  InboxState,
  JsonObject,
} from '@earendil-works/pi-durable';
import { docKinds, inboxState } from '@lab/protocol/activity';

import {
  HANDOFF_KIND,
  type MessageData,
  queuedEntry,
  storedMessage,
} from '../transcript/message-entry';
import { withoutPrivate } from './private';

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

function attachedText(entry: Parameters<typeof storedMessage>[0]) {
  const data = storedMessage(entry);

  return data?.files.some(({ text }) => text !== undefined)
    ? { ...data, files: data.files.map(stripFile) }
    : undefined;
}

export function stripEntry(
  stored: EntryRecord,
  hiddenBefore: Date | undefined
): EntryRecord {
  const entry = withoutPrivate(stored, hiddenBefore);

  const message = entry.model?.[0];

  if (!message) {
    return entry;
  }

  if (entry.kind === HANDOFF_KIND) {
    return {
      ...entry,
      model: [{ content: '', role: 'user', timestamp: message.timestamp }],
    };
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

function stripContent<P extends Part>(
  content: string | readonly P[],
  text: string
) {
  return typeof content === 'string'
    ? text
    : content.map((part) => (part.type === 'text' ? { ...part, text } : part));
}

function stripQueued(item: InboxItem) {
  const entry = queuedEntry(item);

  const attached = entry && attachedText(entry);

  if (!attached) {
    return item;
  }

  if (item.mode === 'write') {
    const model = entry.model?.map((message) => ({
      ...message,
      content: stripContent<Part>(message.content, attached.text),
    }));

    return {
      ...item,
      entry: { ...entry, data: attached, model } as unknown as JsonObject,
    };
  }

  return {
    ...item,
    content: stripContent(item.content, attached.text),
    entry: { ...item.entry, data: attached },
  };
}

function stripInbox({ items }: InboxState) {
  return { items: items.map(stripQueued) };
}

export function stripView(
  view: ConversationView,
  hiddenBefore: Date | undefined
): ConversationView {
  const inbox = inboxState(view);

  return {
    ...view,
    docs: {
      ...view.docs,
      ...(inbox && { [docKinds.inbox]: stripInbox(inbox) }),
    },
    entries: view.entries.map((entry) => stripEntry(entry, hiddenBefore)),
  };
}

const INBOX = `docs/${docKinds.inbox}`;

function stripOp(op: Op, hiddenBefore: Date | undefined): Op {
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
        (added as unknown as EntryRecord[]).map((entry) =>
          stripEntry(entry, hiddenBefore)
        ) as unknown as JsonValue[],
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

export function stripOps(ops: readonly Op[], hiddenBefore: Date | undefined) {
  return ops.map((op) => stripOp(op, hiddenBefore));
}
