import { calendarDate } from '@/lib/format';
import { BookOpen, History } from 'lucide-react';

import { counted, namedTitle, quoted } from './format';
import { listPreview } from './previews';
import type { ToolRenderers, TypedView } from './types';

const pageTitle = namedTitle(
  ({ details }: TypedView<'docs_read'>) => details?.title,
  { unnamed: 'the documentation' }
);

export const docsRenderers = {
  changelog_search: {
    icon: History,
    preview: ({ details }) =>
      listPreview(
        details?.changes.map(({ date, number, title }) => ({
          href: `/changelog#${date}`,
          key: String(number),
          label: title,
          meta: calendarDate(date),
        }))
      ),
    summary: ({ details }) => counted(details?.count, 'change'),
    title: {
      done: ({ args }) => `Searched Lab’s changelog${quoted(args.query)}`,
      running: ({ args }) => `Searching Lab’s changelog${quoted(args.query)}`,
    },
    work: 'searching',
  },
  docs_read: {
    icon: BookOpen,
    preview: ({ details }) =>
      listPreview(
        details?.pages.map(({ path, title }) => ({
          href: `/docs/${path}`,
          key: path,
          label: title,
        }))
      ),
    title: pageTitle('Reading the documentation', 'Read'),
    work: 'searching',
  },
} satisfies Partial<ToolRenderers>;
