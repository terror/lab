import { renderHookWithQuery, stubFetch } from '@/test/helpers';
import { expect, test } from 'vitest';

import { useChatComposer } from './chat-composer';

const file = { name: 'foo', text: 'bar', type: 'file' as const };

function open(id: number) {
  return renderHookWithQuery(() => useChatComposer(id));
}

async function kept(id: number) {
  const { result, unmount } = await open(id);

  const { attachments, quotes } = result.current.composer;

  await unmount();

  return { attachments, quotes };
}

async function leaveSending(status: number) {
  const answer = Promise.withResolvers<Response>();

  stubFetch(() => answer.promise);

  const { result, unmount } = await open(1);

  const { composer, send } = result.current;

  composer.onAttachmentsChange([file]);
  composer.onQuotesChange(['baz']);

  await expect.poll(() => result.current.composer.quotes).toEqual(['baz']);

  send({ attachments: [file], content: 'qux', quotes: ['baz'], steer: false });

  await unmount();

  const away = [await kept(1), await kept(2)];

  answer.resolve(Response.json({ error: 'foo' }, { status }));

  await new Promise((resolve) => setTimeout(resolve, 50));

  return [...away, await kept(1)];
}

test('files and quotes stay with their chat until they are sent', async () => {
  const unsent = { attachments: [file], quotes: ['baz'] };
  const nothing = { attachments: [], quotes: [] };

  expect([await leaveSending(500), await leaveSending(200)]).toEqual([
    [unsent, nothing, unsent],
    [unsent, nothing, nothing],
  ]);
});
