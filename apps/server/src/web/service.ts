import type { ConversationId } from '@earendil-works/pi-durable';
import { z } from 'zod';

import { apiKey } from '../core/credentials';
import { requirePayer } from '../transcript/payer';
import { charge, recordUsage } from '../usage/helpers';
import { checkSpend } from '../usage/spend';

export const searchProviders = [{ id: 'exa', name: 'Exa' }];

const EXA_URL = 'https://api.exa.ai';

const MAX_PAGE_LENGTH = 1_000_000;

const SNIPPET_LENGTH = 4_000;

const DAY = 86_400_000;

const PAGE_AGE_HOURS = 24;

const PAGE_IMAGES = 30;

type WebRecency = 'day' | 'month' | 'week' | 'year';

export type WebImage = { alt: string; url: string };

export type WebResult = {
  image: string | null;
  published: string | null;
  snippet: string;
  title: string;
  url: string;
};

const recencyDays: Record<WebRecency, number> = {
  day: 1,
  month: 31,
  week: 7,
  year: 366,
};

const searchSchema = z.object({
  results: z.array(
    z.object({
      highlights: z.array(z.string()).optional(),
      image: z.string().nullish(),
      publishedDate: z.string().nullish(),
      title: z.string().nullish(),
      url: z.string(),
    })
  ),
});

const contentsSchema = z.object({
  results: z.array(
    z.object({
      extras: z
        .object({
          richImageLinks: z
            .array(z.object({ alt: z.string().nullish(), url: z.string() }))
            .nullish(),
        })
        .nullish(),
      text: z.string().nullish(),
      title: z.string().nullish(),
      url: z.string(),
    })
  ),
  statuses: z
    .array(
      z.object({
        error: z
          .object({
            httpStatusCode: z.number().nullish(),
            tag: z.string().optional(),
          })
          .nullish(),
      })
    )
    .optional(),
});

const NOT_CONFIGURED =
  "Web search isn't set up. The user can add an Exa key in Settings → Providers.";

const costSchema = z.object({
  costDollars: z.object({ total: z.number() }).optional(),
});

async function record(
  conversationId: ConversationId,
  model: string,
  cost: number
) {
  if (cost > 0) {
    await recordUsage(
      conversationId,
      charge({
        cost,
        kind: 'web',
        model,
        provider: 'exa',
      })
    );
  }
}

async function exa(
  conversationId: ConversationId,
  path: string,
  body: object,
  signal: AbortSignal | undefined
) {
  const key = await apiKey('exa');

  if (!key) {
    throw new Error(NOT_CONFIGURED);
  }

  await checkSpend(await requirePayer(conversationId));

  const response = await fetch(`${EXA_URL}${path}`, {
    body: JSON.stringify(body),
    headers: { 'content-type': 'application/json', 'x-api-key': key },
    method: 'POST',
    signal: AbortSignal.any([
      AbortSignal.timeout(20_000),
      ...(signal ? [signal] : []),
    ]),
  });

  if (response.status === 401 || response.status === 403) {
    throw new Error(
      'Exa rejected the API key. The user can update it in Settings → Providers.'
    );
  }

  if (!response.ok) {
    throw new Error(`Web search failed (${response.status}).`);
  }

  const json: unknown = await response.json();

  const cost = costSchema.safeParse(json).data?.costDollars?.total ?? 0;

  await record(conversationId, path.slice(1), cost);

  return json;
}

function isWebAddress(url: string) {
  return /^https?:\/\//i.test(url);
}

export async function webAvailable() {
  return (await apiKey('exa')) !== undefined;
}

export async function fetchPage(
  conversationId: ConversationId,
  {
    fresh,
    images,
    links,
    url,
  }: { fresh?: boolean; images?: boolean; links?: boolean; url: string },
  signal: AbortSignal | undefined
) {
  const { results, statuses } = contentsSchema.parse(
    await exa(
      conversationId,
      '/contents',
      {
        maxAgeHours: fresh ? 0 : PAGE_AGE_HOURS,
        text: {
          maxCharacters: MAX_PAGE_LENGTH,
          ...(links && { linkStyle: 'full' }),
        },
        urls: [url],
        ...(images && { extras: { richImageLinks: PAGE_IMAGES } }),
      },
      signal
    )
  );

  const [page] = results;

  if (!page?.text) {
    const error = statuses?.[0]?.error;

    const reason = [error?.tag, error?.httpStatusCode].filter(Boolean);

    throw new Error(
      reason.length > 0
        ? `Unable to read ${url} (${reason.join(', ')}).`
        : `Unable to read ${url}.`
    );
  }

  return {
    images: (page.extras?.richImageLinks ?? [])
      .filter((image) => isWebAddress(image.url))
      .map((image): WebImage => ({ alt: image.alt ?? '', url: image.url })),
    text: page.text,
    title: page.title ?? url,
    url: page.url,
  };
}

export async function searchWeb(
  conversationId: ConversationId,
  {
    domains,
    limit,
    query,
    recency,
  }: { domains?: string[]; limit: number; query: string; recency?: WebRecency },
  signal: AbortSignal | undefined
): Promise<WebResult[]> {
  const { results } = searchSchema.parse(
    await exa(
      conversationId,
      '/search',
      {
        contents: { highlights: { maxCharacters: SNIPPET_LENGTH } },
        numResults: limit,
        query,
        type: 'auto',
        ...(domains?.length && { includeDomains: domains }),
        ...(recency && {
          startPublishedDate: new Date(
            Date.now() - recencyDays[recency] * DAY
          ).toISOString(),
        }),
      },
      signal
    )
  );

  return results.map(({ highlights, image, publishedDate, title, url }) => ({
    image: image && isWebAddress(image) ? image : null,
    published: publishedDate ?? null,
    snippet: highlights?.join(' ') ?? '',
    title: title ?? url,
    url,
  }));
}
