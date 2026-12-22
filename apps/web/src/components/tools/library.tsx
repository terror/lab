import { formatBytes, plural, shortDate } from '@/lib/format';
import { FileText, Search } from 'lucide-react';

import { counted, quoted, readRange, text, times } from './format';
import { PreviewList, PreviewPassage } from './previews';
import type { ToolRenderers } from './types';

export const libraryRenderers = {
  library_read: {
    preview: ({ details }) => {
      const passage = text(details?.passage);

      return passage ? <PreviewPassage>{passage}</PreviewPassage> : undefined;
    },
    icon: FileText,
    summary: ({ details }) => readRange(details),
    tally: (files) => `read ${plural(files, 'file')}`,
    title: ({ active, details }) => {
      const name = text(details?.name);

      if (active) {
        return 'Reading a file';
      }

      return name ? `Read ${name}` : 'Read a file';
    },
    yields: 'source',
  },
  library_search: {
    preview: ({ details }) => {
      const entries = details?.entries ?? [];

      if (entries.length === 0) {
        return undefined;
      }

      return (
        <PreviewList
          items={entries.map(({ createdAt, id, name, size }) => ({
            key: String(id),
            label: name,
            meta: `${formatBytes(size)} · ${shortDate(createdAt)}`,
          }))}
        />
      );
    },
    icon: Search,
    summary: ({ details }) => counted(details?.count, 'file'),
    tally: times('searched your library'),
    title: ({ active, args }) =>
      `${active ? 'Searching' : 'Searched'} your library${quoted(args.query)}`,
  },
} satisfies Partial<ToolRenderers>;
