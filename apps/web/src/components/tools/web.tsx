import { Globe } from 'lucide-react';

import { counted, namedTitle, quoted, text } from './format';
import { listPreview, passagePreview } from './previews';
import type { ToolRenderers, TypedView } from './types';

const pageTitle = namedTitle(
  ({ details }: TypedView<'web_fetch'>) => details?.title,
  { unnamed: 'a page' }
);

export const webRenderers = {
  web_fetch: {
    declined: 'Didn’t open a page',
    icon: Globe,
    preview: passagePreview,
    summary: ({ details }) => text(details?.domain),
    title: pageTitle('Reading a page', 'Read'),
    work: 'searching',
  },
  web_search: {
    icon: Globe,
    preview: ({ details }) =>
      listPreview(
        details?.results.map(({ domain, title, url }) => ({
          href: url,
          key: url,
          label: title,
          meta: domain,
        }))
      ),
    summary: ({ details }) => counted(details?.count, 'result'),
    title: {
      done: ({ args }) => `Searched the web${quoted(args.query)}`,
      running: ({ args }) => `Searching the web${quoted(args.query)}`,
    },
    work: 'searching',
  },
} satisfies Partial<ToolRenderers>;
