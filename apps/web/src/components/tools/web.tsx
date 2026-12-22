import { plural } from '@/lib/format';
import { Globe } from 'lucide-react';

import { counted, quoted, text, times } from './format';
import { PreviewList, PreviewPassage } from './previews';
import type { ToolRenderers } from './types';

export const webRenderers = {
  web_fetch: {
    icon: Globe,
    preview: ({ details }) => {
      const passage = text(details?.passage);

      return passage ? <PreviewPassage>{passage}</PreviewPassage> : undefined;
    },
    summary: ({ details }) => text(details?.domain),
    tally: (pages) => `read ${plural(pages, 'page')}`,
    title: ({ active, details }) => {
      const title = text(details?.title);

      if (active) {
        return 'Reading a page';
      }

      return title ? `Read “${title}”` : 'Read a page';
    },
    yields: 'source',
  },
  web_search: {
    icon: Globe,
    preview: ({ details }) => {
      const results = details?.results ?? [];

      if (results.length === 0) {
        return undefined;
      }

      return (
        <PreviewList
          items={results.map(({ domain, title, url }) => ({
            href: url,
            key: url,
            label: title,
            meta: domain,
          }))}
        />
      );
    },
    summary: ({ details }) => counted(details?.count, 'result'),
    tally: times('searched'),
    title: ({ active, args }) =>
      `${active ? 'Searching' : 'Searched'} the web${quoted(args.query)}`,
  },
} satisfies Partial<ToolRenderers>;
