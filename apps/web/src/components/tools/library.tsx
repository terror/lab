import { formatBytes, shortDate } from '@/lib/format';
import { FileText, Search } from 'lucide-react';

import { counted, namedTitle, quoted, readRange } from './format';
import { listPreview, passagePreview } from './previews';
import type { ToolRenderers, TypedView } from './types';

const fileTitle = namedTitle(
  ({ details }: TypedView<'library_read'>) => details?.name,
  { named: (name) => name, unnamed: 'a file' }
);

export const libraryRenderers = {
  library_read: {
    preview: passagePreview,
    icon: FileText,
    summary: ({ details }) => readRange(details),
    title: fileTitle('Reading a file', 'Read'),
    work: 'searching',
  },
  library_search: {
    preview: ({ details }) =>
      listPreview(
        details?.entries?.map(({ createdAt, id, name, size }) => ({
          key: String(id),
          label: name,
          meta: `${formatBytes(size)} · ${shortDate(createdAt)}`,
        }))
      ),
    icon: Search,
    summary: ({ details }) => counted(details?.count, 'file'),
    title: {
      done: ({ args }) => `Searched your library${quoted(args.query)}`,
      running: ({ args }) => `Searching your library${quoted(args.query)}`,
    },
    work: 'searching',
  },
} satisfies Partial<ToolRenderers>;
