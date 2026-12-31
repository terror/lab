import type { LibraryItem } from '@/lib/data/library';

export function libraryItem(item: Partial<LibraryItem> = {}): LibraryItem {
  return {
    conversation: { id: 1, title: 'foo' },
    createdAt: new Date(0).toISOString(),
    id: 1,
    kind: 'file',
    mimeType: 'text/plain',
    name: 'foo',
    preview: null,
    size: 1,
    upload: null,
    ...item,
  };
}
