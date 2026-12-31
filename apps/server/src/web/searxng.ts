import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';

import { credentials } from '../core/credentials';
import { serverAddress, serverFetch } from '../core/own-servers';
import { within } from '../core/requests';
import { SEARXNG } from '../core/server-only';
import { domain } from './addresses';
import type { SearchOptions, WebResult } from './types';

export const SEARXNG_EXAMPLE = 'http://localhost:8080';

const CHECK_TIMEOUT = 5_000;

const SEARCH_TIMEOUT = 15_000;

const RESULTS = 8;

const SYNTAX = /(^|\s)[!:<?]+/g;

const NO_JSON =
  'This SearXNG doesn’t allow JSON. Add json to search.formats in its settings.yml';

const searchSchema = z.object({
  results: z.array(
    z.object({
      content: z.string().nullish(),
      publishedDate: z.string().nullish(),
      title: z.string().nullish(),
      url: z.string().nullish(),
    })
  ),
  unresponsive_engines: z.array(z.array(z.string())).default([]),
});

const emptySchema = z.object({ error: z.string() });

export async function searxngAddress(workspaceId: number) {
  const credential = await credentials(workspaceId).read(SEARXNG);

  return credential?.type === 'api_key' ? credential.env?.address : undefined;
}

export async function checkSearxng(value: string) {
  const address = serverAddress(value, SEARXNG_EXAMPLE);

  const response = await serverFetch(`${address}/search?format=json`, {
    signal: AbortSignal.timeout(CHECK_TIMEOUT),
  }).catch(() => {
    throw new HTTPException(400, {
      message: `Couldn’t reach SearXNG at ${address}`,
    });
  });

  const answer: unknown = await response.json().catch(() => undefined);

  if (response.status === 403) {
    throw new HTTPException(400, { message: NO_JSON });
  }

  if (response.status !== 400 || !emptySchema.safeParse(answer).success) {
    throw new HTTPException(400, {
      message: `The server at ${address} doesn’t answer like SearXNG`,
    });
  }

  return address;
}

function site(value: string) {
  return value.replace(/^https?:\/\//i, '').replace(/\/+$/, '');
}

function isOn(url: string, sites: readonly string[]) {
  const host = domain(url);

  return sites.some((candidate) => {
    const wanted = domain(`https://${candidate}`);

    return host === wanted || host.endsWith(`.${wanted}`);
  });
}

export async function searchSearxng(
  address: string,
  { domains = [], limit = RESULTS, query, recency }: SearchOptions,
  signal: AbortSignal | undefined
): Promise<WebResult[]> {
  const sites = domains.map(site);

  const words = query.replaceAll(SYNTAX, '$1').trim();

  const only = sites.map((name) => `site:${name}`).join(' OR ');

  const search = new URLSearchParams({
    format: 'json',
    q: only ? `${words} (${only})` : words,
    ...(recency && { time_range: recency }),
  });

  const response = await serverFetch(`${address}/search?${search.toString()}`, {
    signal: within(SEARCH_TIMEOUT, signal),
  }).catch((error: unknown) => {
    signal?.throwIfAborted();

    throw new Error(
      'Web search failed, because SearXNG can’t be reached. The user can check it in Settings → Providers.',
      { cause: error }
    );
  });

  if (!response.ok) {
    throw new Error(`Web search failed (${response.status}).`);
  }

  const { results, unresponsive_engines: silent } = searchSchema.parse(
    await response.json()
  );

  if (results.length === 0 && silent.length > 0) {
    const engines = silent.map((engine) => engine.join(': ')).join(', ');

    throw new Error(
      `Web search failed, because the search engines SearXNG uses didn’t answer (${engines}). It may work again in a few minutes.`
    );
  }

  return results
    .flatMap(({ content, publishedDate, title, url }) =>
      url && /^https?:\/\/[^/]/i.test(url)
        ? [
            {
              image: null,
              published: publishedDate ?? null,
              snippet: content ?? '',
              title: title || url,
              url,
            },
          ]
        : []
    )
    .filter(({ url }) => sites.length === 0 || isOn(url, sites))
    .slice(0, limit);
}
