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
  once,
  page,
  text,
  templates,
} from '@lab/harness';

import { domain, mayOpen, rememberFound } from './addresses';
import { THIN_PAGE, fetchPage, searchAvailable, searchWeb } from './service';
import type { WebImage, WebPage, WebResult } from './types';

const UNSEEN =
  'Not opened, because this address didn’t come from the user, a search result, or a page read in this chat. Find it with web_search, or read a page that links to it with links set to true. If neither turns it up, ask the user for the link.';

const WEB_READ_LENGTH = 100_000;

function listing(results: readonly WebResult[]) {
  if (results.length === 0) {
    return 'No results.';
  }

  return results
    .map(
      ({ image, published, snippet, title, url }, index) =>
        `[${index + 1}] ${title}\n${url}${published ? ` · ${published.slice(0, 10)}` : ''}\n${image ? `Image: ${image}\n` : ''}${snippet}`
    )
    .join('\n\n');
}

function pictured(images: readonly WebImage[]) {
  if (images.length === 0) {
    return 'This page lists no images.';
  }

  const lines = images.map(({ alt, url }) =>
    `- ${url} ${alt.replace(/\s+/g, ' ').trim()}`.trimEnd()
  );

  return ['Images on this page:', ...lines].join('\n');
}

function opened({ viewed }: WebPage) {
  if (!viewed) {
    return undefined;
  }

  const documents = viewed.documents.map(
    ({ path, url }) =>
      `It shows a PDF from ${url}, saved on your computer as ${path}. Read that with sandbox_read, one page at a time.`
  );

  return [
    'This page shows more in a browser, so it was opened in one on your computer, and the text above includes what the browser showed.',
    ...documents,
    `A picture of the page is at ${viewed.picture}, to look at with sandbox_read when the text leaves something out.`,
  ].join(' ');
}

function framed({ frames = [], text: read, viewed }: WebPage) {
  if (viewed || read.length >= THIN_PAGE || frames.length === 0) {
    return undefined;
  }

  const names = [...new Set(frames.filter(Boolean))];

  const viewer =
    names.length > 0
      ? names.map((name) => `“${name}”`).join(' and ')
      : 'an embedded frame';

  return `This page has little text of its own. What it shows is in ${viewer}, which only loads in a browser. Its address isn’t in the page, so downloading the page won’t show it either. Look for it on another site, or give the user the link to this page.`;
}

const webSearch = readTool({
  name: 'web_search',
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
          { domains, limit, query, recency },
          context.abortSignal
        )
      );

      await rememberFound(
        api,
        results.flatMap(({ image, url }) => (image ? [url, image] : [url])),
        context
      );

      return {
        details: {
          count: results.length,
          results: results.map(({ published, snippet, title, url }) => ({
            domain: domain(url),
            published,
            snippet,
            title,
            url,
          })),
        },
        output: text(listing(results)),
      };
    }),
});

const webFetch = readTool({
  name: 'web_fetch',
  parameters: obj({
    fresh: opt(
      bool({
        description:
          'Read the page as it is right now, for prices, scores, news, and anything else that changes during the day.',
      })
    ),
    images: opt(
      bool({
        description:
          'Also list the addresses of the page’s images, to show one with image_show.',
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
  execute: async ({ fresh, images, links, offset, url }, api, context) => {
    if (!(await mayOpen(api, url, context))) {
      return failure(UNSEEN);
    }

    return caught(async () => {
      const fetched = await once(api, 'page', context, () =>
        fetchPage(
          api.conversationId,
          { fresh, images, links, url },
          context.abortSignal
        )
      );

      await rememberFound(
        api,
        fetched.images.map((image) => image.url),
        context
      );

      const shown = page(fetched.text, offset ?? 0, WEB_READ_LENGTH, {
        ending: 'page',
        next: (end) => `Call web_fetch with offset ${end} to continue.`,
      });

      return {
        details: {
          domain: domain(fetched.url),
          title: fetched.title,
          url: fetched.url,
          ...shown.details,
        },
        output: text(
          templates.webPage({
            text: [
              shown.text,
              images && pictured(fetched.images),
              opened(fetched),
              framed(fetched),
            ]
              .filter(Boolean)
              .join('\n\n'),
            title: fetched.title,
            url: fetched.url,
          })
        ),
      };
    });
  },
});

export const web = defineExtension({
  name: 'lab.web',
  sections: [
    section('web', async () =>
      (await searchAvailable()) ? templates.web : templates.webPages
    ),
  ],
  tools: [webFetch, webSearch],
});
