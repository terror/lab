import { expect, test } from 'bun:test';

import { signIn } from '../../test/auth';
import { call, chat, entries, raw } from '../../test/client';

test('images are served by url instead of inline', async () => {
  const headers = await signIn();

  const id = await chat(headers, {
    attachments: [
      { data: 'Zm9v', mimeType: 'image/png', name: 'foo.png', type: 'image' },
    ],
    content: 'bar',
    model: { id: 'anthropic/claude-haiku-5.5', provider: 'vercel-ai-gateway' },
  });

  const items = await entries(headers, id);

  const opening = await call(headers, 'GET', `/conversations/${id}/view`);

  const message = items.find(({ kind }) => kind === 'lab.message');

  const image = await raw(
    headers,
    `/conversations/${id}/entries/${message?.id}/images/0`
  );

  const missing = await raw(
    headers,
    `/conversations/${id}/entries/${message?.id}/images/1`
  );

  expect({
    content: message?.model?.[0]?.content,
    image: [image.headers.get('content-type'), await image.text()],
    missing: missing.status,
    opening: opening.body,
  }).toEqual({
    content: [
      { text: 'bar', type: 'text' },
      { data: '', mimeType: 'image/png', type: 'image' },
    ],
    image: ['image/png', 'foo'],
    missing: 404,
    opening: {
      view: {
        conversation: expect.objectContaining({ id }),
        docs: expect.any(Object),
        entries: items,
      },
    },
  });
});
