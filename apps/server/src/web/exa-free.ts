import { z } from 'zod';

import { within } from '../core/requests';
import {
  RESULTS,
  SNIPPET_LENGTH,
  exaResults,
  publishedSince,
  searchSchema,
} from './exa';
import type { SearchOptions } from './types';

export const EXA_FREE = 'exa-free';

const FREE_URL = 'https://mcp.exa.ai/mcp?tools=web_search_advanced_exa';

const REFUSED: Partial<Record<number, string>> = {
  403: 'Exa doesn’t allow free searches from this server. The user can add another search provider in Settings → Providers.',
  429: 'Exa’s free searches have run out for now. The user can try again later, or add an Exa key in Settings → Providers.',
};

const answerSchema = z.object({
  result: z.object({
    content: z.tuple([z.object({ text: z.string() })]).rest(z.unknown()),
    isError: z.boolean().default(false),
  }),
});

function readEvent(body: string): unknown {
  const line = body.split('\n').find((part) => part.startsWith('data:'));

  return JSON.parse(line ? line.slice('data:'.length) : body);
}

export async function searchExaFree(
  { domains, limit = RESULTS, query, recency }: SearchOptions,
  signal: AbortSignal | undefined
) {
  const response = await fetch(FREE_URL, {
    body: JSON.stringify({
      id: 1,
      jsonrpc: '2.0',
      method: 'tools/call',
      params: {
        arguments: {
          enableHighlights: true,
          highlightsMaxCharacters: SNIPPET_LENGTH,
          numResults: limit,
          query,
          ...(domains?.length && { includeDomains: domains }),
          ...(recency && {
            startPublishedDate: publishedSince(recency).slice(0, 10),
          }),
        },
        name: 'web_search_advanced_exa',
      },
    }),
    headers: {
      accept: 'application/json, text/event-stream',
      'content-type': 'application/json',
    },
    method: 'POST',
    signal: within(20_000, signal),
  });

  if (!response.ok) {
    throw new Error(
      REFUSED[response.status] ?? `Web search failed (${response.status}).`
    );
  }

  const {
    content: [{ text }],
    isError,
  } = answerSchema.parse(readEvent(await response.text())).result;

  if (isError) {
    throw new Error(`Web search failed. Exa said: ${text}`);
  }

  return exaResults(searchSchema.parse(JSON.parse(text)));
}
