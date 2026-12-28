import type { EntryRecord } from '@earendil-works/pi-durable';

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
