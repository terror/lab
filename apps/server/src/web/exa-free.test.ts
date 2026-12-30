import { fauxAssistantMessage } from '@earendil-works/pi-ai';
import { expect, setSystemTime, spyOn, test } from 'bun:test';

import { signInAdmin } from '../../test/auth';
import { chat, connectProvider, toolOutputs } from '../../test/client';
import { script, toolCall } from '../../test/models';

function event(text: string, isError = false) {
  const data = { result: { content: [{ text, type: 'text' }], isError } };

  return new Response(`event: message\ndata: ${JSON.stringify(data)}\n\n`);
}

test('searches use Exa without a key when that is all there is', async () => {
  const headers = await signInAdmin();

  const answers = [
    event(
      JSON.stringify({
        results: [
          {
            highlights: ['a'.repeat(4001)],
            publishedDate: '2026-01-02T00:00:00.000Z',
            title: 'Foo',
            url: 'https://foo.example/a',
          },
        ],
      })
    ),
    event('{"requestId":"foo"}'),
    event('bar', true),
    new Response(null, { status: 429 }),
  ];

  const exa = spyOn(globalThis, 'fetch').mockImplementation(
    Object.assign(async () => answers.shift() ?? Response.error(), {
      preconnect: fetch.preconnect,
    })
  );

  await connectProvider(headers, 'exa-free');

  setSystemTime(new Date('2026-01-08T00:00:00.000Z'));

  script(
    toolCall('web_search', {
      domains: ['foo.example'],
      query: 'foo',
      recency: 'week',
    }),
    toolCall('web_search', { query: 'foo' }),
    toolCall('web_search', { query: 'foo' }),
    toolCall('web_search', { query: 'foo' }),
    fauxAssistantMessage('bar')
  );

  const id = await chat(headers, { content: 'foo' });

  const [, init] = exa.mock.calls[0] ?? [];

  expect({
    outputs: await toolOutputs(headers, id),
    request: JSON.parse(init?.body as string),
  }).toEqual({
    outputs: [
      `[1] Foo\nhttps://foo.example/a · 2026-01-02\n${'a'.repeat(4000)}`,
      'No results.',
      'Web search failed. Exa said: bar',
      'Exa’s free searches have run out for now. The user can try again later, or add an Exa key in Settings → Providers.',
    ],
    request: {
      id: 1,
      jsonrpc: '2.0',
      method: 'tools/call',
      params: {
        arguments: {
          enableHighlights: true,
          highlightsMaxCharacters: 4000,
          includeDomains: ['foo.example'],
          numResults: 5,
          query: 'foo',
          startPublishedDate: '2026-01-01',
        },
        name: 'web_search_advanced_exa',
      },
    },
  });
});
