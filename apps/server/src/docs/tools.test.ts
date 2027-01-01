import { fauxAssistantMessage } from '@earendil-works/pi-ai';
import { expect, test } from 'bun:test';

import { signIn } from '../../test/auth';
import { chat, toolOutputs } from '../../test/client';
import { script, toolCall } from '../../test/models';

test('the agent finds and reads pages of the documentation', async () => {
  const headers = await signIn();

  script(
    toolCall('docs_read', {}),
    toolCall('docs_read', { page: '/docs/start/local-models' }),
    toolCall('docs_read', { page: 'foo' }),
    fauxAssistantMessage('bar')
  );

  const source = await Bun.file(
    new URL('../../../../docs/start/local-models.md', import.meta.url)
  ).text();

  const [list, page, missing] = await toolOutputs(
    headers,
    await chat(headers, { content: 'baz' })
  );

  expect([list?.split('\n')[0], page, missing]).toEqual([
    '[start/install] Install: What you need, what the command does and how to sign in.',
    source.replaceAll(/<!--.*-->\n+/g, ''),
    'No page has that name. Call docs_read without a page to list them.',
  ]);
});

test('the agent searches the changelog by words and days', async () => {
  const headers = await signIn();

  script(
    toolCall('changelog_search', {
      after: '2026-11-15',
      before: '2026-11-15',
      query: 'CMD-K chat',
    }),
    toolCall('changelog_search', {
      after: '2026-11-15',
      before: '2026-11-15',
      query: 'chat',
    }),
    toolCall('changelog_search', { before: '2000-01-01' }),
    toolCall('changelog_search', { after: 'foo' }),
    fauxAssistantMessage('bar')
  );

  const [found, many, none, invalid] = await toolOutputs(
    headers,
    await chat(headers, { content: 'baz' })
  );

  expect([found, many?.split('\n').at(-1), none, invalid]).toEqual([
    '2026-11-15 Search from anywhere with Cmd-K: Press Cmd-K or use the search button in the sidebar to find a chat or run an action.',
    '[Only the newest 20 of 21 are listed. Add a word to the query, or use before to see older ones.]',
    'No matching changes.',
    'Write dates like 2026-01-31.',
  ]);
});
