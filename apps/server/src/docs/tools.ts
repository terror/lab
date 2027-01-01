import { defineExtension, section } from '@earendil-works/pi-durable';
import {
  failure,
  listing,
  obj,
  opt,
  readTool,
  str,
  templates,
  text,
} from '@lab/harness';
import { type Change, matching } from '@lab/protocol/changelog';
import type { Page } from '@lab/protocol/docs';
import { CHANGELOG_SEARCH_LIMIT, SEARCH_LENGTH } from '@lab/protocol/lengths';

import { isDate } from '../core/timezone';
import { env } from '../env';
import { readChangelog, readDocs } from './sources' with { type: 'macro' };

export const changelog: Change[] = readChangelog();

const pages: Page[] = readDocs();

const docsRead = readTool({
  name: 'docs_read',
  parameters: obj({
    page: opt(str({ description: 'The page to read, like start/install.' })),
  }),
  execute: async (args) => {
    if (args.page === undefined) {
      return {
        details: { pages: pages.map(({ path, title }) => ({ path, title })) },
        output: listing(pages, {
          empty: 'No pages.',
          line: ({ detail, path, title }) => `[${path}] ${title}: ${detail}`,
        }),
      };
    }

    const wanted = args.page.replace(/^\/?docs\//, '');

    const page = pages.find(({ path }) => path === wanted);

    if (!page) {
      return failure(
        'No page has that name. Call docs_read without a page to list them.'
      );
    }

    const { path, source, title } = page;

    return {
      details: { pages: [{ path, title }], title },
      output: text(source),
    };
  },
});

const changelogSearch = readTool({
  name: 'changelog_search',
  parameters: obj({
    after: opt(
      str({
        description: 'Only changes on or after this day, like 2026-01-31.',
      })
    ),
    before: opt(
      str({
        description: 'Only changes on or before this day, like 2026-01-31.',
      })
    ),
    query: opt(
      str({
        description: 'Words that all appear in the change.',
        maxLength: SEARCH_LENGTH,
      })
    ),
  }),
  execute: async ({ after, before, query = '' }) => {
    if (![after, before].every((day) => day === undefined || isDate(day))) {
      return failure('Write dates like 2026-01-31.');
    }

    const found = matching(changelog, query).filter(
      ({ date }) =>
        (after === undefined || date >= after) &&
        (before === undefined || date <= before)
    );

    const changes = found.slice(0, CHANGELOG_SEARCH_LIMIT);

    return {
      details: {
        changes: changes.map(({ date, number, title }) => ({
          date,
          number,
          title,
        })),
        count: found.length,
      },
      output: listing(changes, {
        empty: 'No matching changes.',
        line: ({ date, description, title }) =>
          `${date} ${title}: ${description}`,
        note:
          found.length > changes.length
            ? `Only the newest ${changes.length} of ${found.length} are listed. Add a word to the query, or use before to see older ones.`
            : undefined,
      }),
    };
  },
});

export const docs = defineExtension({
  name: 'lab.docs',
  sections: [
    section('docs', () =>
      templates.docs({ origin: new URL(env.LAB_ORIGIN).origin })
    ),
  ],
  tools: [changelogSearch, docsRead],
});
