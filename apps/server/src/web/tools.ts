import { defineExtension, section } from '@earendil-works/pi-durable';
import {
  arr,
  bool,
  int,
  obj,
  oneOf,
  opt,
  str,
  caught,
  failure,
  readTool,
  requestApproval,
  whenApproved,
  once,
  page,
  text,
  templates,
  descriptions,
} from '@lab/harness';

import { permission, rememberFound } from './addresses';
import { type WebResult, fetchPage, searchWeb, webAvailable } from './service';

const UNSEEN =
  'Not opened, because this address didn’t come from the user, a search result, or a page read in this chat, and nobody can approve it here. Find it with web_search, or read a page that links to it with links set to true.';

const WEB_READ_LENGTH = 100_000;

function domain(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

function listing(results: readonly WebResult[]) {
  if (results.length === 0) {
    return 'No results.';
  }

  return results
    .map(
      ({ published, snippet, title, url }, index) =>
        `[${index + 1}] ${title}\n${url}${published ? ` · ${published.slice(0, 10)}` : ''}\n${snippet}`
    )
    .join('\n\n');
}

const webSearch = readTool({
  name: 'web_search',
  description: descriptions.webSearch,
  parameters: obj({
    domains: opt(
      arr(str({ minLength: 1 }), {
        description: 'Only return results from these domains.',
      })
    ),
    limit: opt(
      int({
        description: 'How many results to return.',
        maximum: 10,
        minimum: 1,
      })
    ),
    query: str({
      description: 'What to search for.',
      maxLength: 400,
      minLength: 1,
    }),
    recency: opt(
      oneOf(['day', 'week', 'month', 'year'], {
        description: 'Only return results published within this period.',
      })
    ),
  }),
  execute: ({ domains, limit, query, recency }, api, context) =>
    caught(async () => {
      const results = await once(api, 'results', context, () =>
        searchWeb(
          api.conversationId,
          { domains, limit: limit ?? 5, query, recency },
          context.abortSignal
        )
      );

      await rememberFound(
        api,
        results.map((result) => result.url),
        context
      );

      return {
        details: {
          count: results.length,
          results: results.map((result) => ({
            ...result,
            domain: domain(result.url),
          })),
        },
        output: text(listing(results)),
      };
    }),
});

const webFetch = readTool({
  name: 'web_fetch',
  description: descriptions.webFetch,
  parameters: obj({
    fresh: opt(
      bool({
        description:
          'Read the page as it is right now, for prices, scores, news, and anything else that changes during the day.',
      })
    ),
    links: opt(
      bool({
        description:
          'Keep the page’s links as markdown, to follow them to other pages.',
      })
    ),
    offset: opt(
      int({
        description: 'Character offset to continue reading from.',
        minimum: 0,
      })
    ),
    url: str({ description: 'The URL to read.', minLength: 1 }),
  }),
  execute: async ({ fresh, links, offset, url }, api, context) => {
    const allowed = await permission(api, url, context);

    if (allowed === 'refuse') {
      return failure(UNSEEN);
    }

    const asked =
      allowed === 'ask'
        ? requestApproval(api, context, {
            action: `Open a page on ${domain(url)}`,
            summary: [url],
          })
        : Promise.resolve({ approval: undefined, approved: true });

    return whenApproved(asked, 'The user declined to open this page.', () =>
      caught(async () => {
        const fetched = await once(api, 'page', context, () =>
          fetchPage(
            api.conversationId,
            { fresh, links, url },
            context.abortSignal
          )
        );

        const shown = page(fetched.text, offset ?? 0, WEB_READ_LENGTH, {
          ending: 'page',
          next: (end) => `Call web_fetch with offset ${end} to continue.`,
        });

        return {
          details: {
            domain: domain(fetched.url),
            end: shown.end,
            passage: shown.passage,
            start: shown.start,
            title: fetched.title,
            total: shown.total,
            url: fetched.url,
          },
          output: text(
            templates.webPage({
              text: shown.text,
              title: fetched.title,
              url: fetched.url,
            })
          ),
        };
      })
    );
  },
});

export const web = defineExtension({
  name: 'lab.web',
  sections: [
    section('web', async () =>
      (await webAvailable()) ? templates.web : undefined
    ),
  ],
  tools: [webFetch, webSearch],
});
