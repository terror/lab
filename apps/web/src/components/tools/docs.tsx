import { calendarDate } from '@/lib/format';
import { BookOpen, History } from 'lucide-react';

import { counted, namedTitle, quoted } from './format';
import { PreviewList } from './previews';
import type { ToolRenderers, TypedView } from './types';

const pageTitle = namedTitle(
  ({ details }: TypedView<'docs_read'>) => details?.title,
  { unnamed: 'the documentation' }
);

export const docsRenderers = {
  changelog_search: {
    icon: History,
    preview: ({ details }) => {
      const changes = details?.changes ?? [];

      if (changes.length === 0) {
        return undefined;
      }

      return (
        <PreviewList
          items={changes.map(({ date, number, title }) => ({
            href: `/changelog#${date}`,
            key: String(number),
            label: title,
            meta: calendarDate(date),
          }))}
        />
      );
    },
    summary: ({ details }) => counted(details?.count, 'change'),
    title: ({ active, args }) =>
      `${active ? 'Searching' : 'Searched'} Lab’s changelog${quoted(args.query)}`,
    work: 'searching',
  },
  docs_read: {
    icon: BookOpen,
    preview: ({ details }) => {
      const pages = details?.pages ?? [];

      if (pages.length === 0) {
        return undefined;
      }

      return (
        <PreviewList
          items={pages.map(({ path, title }) => ({
            href: `/docs/${path}`,
            key: path,
            label: title,
          }))}
        />
      );
    },
    title: pageTitle('Reading the documentation', 'Read'),
    work: 'searching',
  },
} satisfies Partial<ToolRenderers>;
