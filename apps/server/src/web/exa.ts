import type { ConversationId } from '@earendil-works/pi-durable';
import { z } from 'zod';

import { apiKey } from '../core/credentials';
import { checkKey, within } from '../core/requests';
import { workspaceOf } from '../core/workspaces';
import { requirePayer } from '../transcript/payer';
import { charge, recordUsage } from '../usage/helpers';
import { checkSpend } from '../usage/spend';
import {
  PAGE_IMAGES,
  type PageOptions,
  type SearchOptions,
  type WebPage,
  type WebRecency,
  type WebResult,
} from './types';

export const EXA = 'exa';

const EXA_URL = 'https://api.exa.ai';

const MAX_PAGE_LENGTH = 1_000_000;

export const SNIPPET_LENGTH = 4_000;

const DAY = 86_400_000;

const PAGE_AGE_HOURS = 24;

export const RESULTS = 5;

const recencyDays: Record<WebRecency, number> = {
  day: 1,
  month: 31,
  week: 7,
  year: 366,
};

export const searchSchema = z.object({
  results: z
    .array(
      z.object({
        highlights: z.array(z.string()).optional(),
        image: z.string().nullish(),
        publishedDate: z.string().nullish(),
        title: z.string().nullish(),
        url: z.string(),
      })
    )
    .default([]),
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

export const NOT_CONFIGURED =
  "Web search isn't set up. The user can add a search provider in Settings → Providers.";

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
        provider: EXA,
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
  const key = await apiKey(await workspaceOf(conversationId), EXA);

  if (!key) {
    throw new Error(NOT_CONFIGURED);
  }

  await checkSpend(await requirePayer(conversationId));

  const response = await fetch(`${EXA_URL}${path}`, {
    body: JSON.stringify(body),
    headers: { 'content-type': 'application/json', 'x-api-key': key },
    method: 'POST',
    signal: within(20_000, signal),
  });

  checkKey(response, 'Exa');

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

export async function readWithExa(
  conversationId: ConversationId,
  { fresh, images, links, url }: PageOptions,
  signal: AbortSignal | undefined
): Promise<WebPage> {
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
      .map((image) => ({ alt: image.alt ?? '', url: image.url })),
    text: page.text,
    title: page.title ?? url,
    url: page.url,
  };
}

export function publishedSince(recency: WebRecency) {
  return new Date(Date.now() - recencyDays[recency] * DAY).toISOString();
}

export function exaResults({
  results,
}: z.infer<typeof searchSchema>): WebResult[] {
  return results.map(({ highlights, image, publishedDate, title, url }) => ({
    image: image && isWebAddress(image) ? image : null,
    published: publishedDate ?? null,
    snippet: highlights?.join(' ').slice(0, SNIPPET_LENGTH) ?? '',
    title: title ?? url,
    url,
  }));
}

export async function searchExa(
  conversationId: ConversationId,
  { domains, limit = RESULTS, query, recency }: SearchOptions,
  signal: AbortSignal | undefined
) {
  const found = searchSchema.parse(
    await exa(
      conversationId,
      '/search',
      {
        contents: { highlights: { maxCharacters: SNIPPET_LENGTH } },
        numResults: limit,
        query,
        type: 'auto',
        ...(domains?.length && { includeDomains: domains }),
        ...(recency && { startPublishedDate: publishedSince(recency) }),
      },
      signal
    )
  );

  return exaResults(found);
}
