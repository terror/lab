import type { Op } from '@earendil-works/chord/delta';
import type { ConversationView, EntryRecord } from '@earendil-works/pi-durable';

type Part = { data?: string; type: string };

function stripPart(part: Part): Part {
  return part.type === 'image' ? { ...part, data: '' } : part;
}

export function stripImages(entry: EntryRecord): EntryRecord {
  const message = entry.model?.[0];

  if (
    !message ||
    typeof message.content === 'string' ||
    !message.content.some(({ type }) => type === 'image')
  ) {
    return entry;
  }

  return {
    ...entry,
    model: [
      { ...message, content: message.content.map(stripPart) },
      ...(entry.model?.slice(1) ?? []),
    ] as EntryRecord['model'],
  };
}

export function stripView(view: ConversationView): ConversationView {
  return { ...view, entries: view.entries.map(stripImages) };
}

function isImage(value: unknown) {
  return (
    typeof value === 'object' &&
    value !== null &&
    'type' in value &&
    value.type === 'image' &&
    'data' in value
  );
}

export function stripOps(ops: readonly Op[]) {
  const encoded = ops.map((op) =>
    op[0] !== 'r' && op[1][0] === 'entries'
      ? JSON.stringify(op, (_key, value: unknown) =>
          isImage(value) ? Object.assign({}, value, { data: '' }) : value
        )
      : JSON.stringify(op)
  );

  return `[${encoded.join(',')}]`;
}

export function imageAt(entry: EntryRecord | undefined, index: number) {
  const content = entry?.model?.[0]?.content;

  if (!Array.isArray(content)) {
    return undefined;
  }

  const images = content.flatMap((part) =>
    part.type === 'image' ? [part] : []
  );

  return images[index];
}
