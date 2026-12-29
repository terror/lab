import { afterEach, expect, test } from 'bun:test';

import { signIn, signInAdmin } from '../../test/auth';
import { call, chat, toolDetails, toolOutputs } from '../../test/client';
import { png, shownImages } from '../../test/computer';
import { clearConnectors, track } from '../../test/connectors';
import { servePictureMcp } from '../../test/mcp';
import { script, toolCall } from '../../test/models';
import { env } from '../env';
import { keepPictures } from './pictures';

afterEach(clearConnectors);

const picture = png.toString('base64');

async function connected(pictures: readonly string[]) {
  const headers = await signInAdmin();

  const { url } = track(servePictureMcp(pictures));

  const { body } = await call(headers, 'POST', '/connectors', {
    name: 'Foo',
    url,
  });

  await call(headers, 'PUT', `/connectors/${body.connectors[0].id}/tools`, {
    choices: { draw: 'allow' },
  });

  return headers;
}

async function newest(headers: Headers, conversationId: number) {
  const { items } = (await call(headers, 'GET', '/library')).body;

  return items.filter(
    ({ conversation }: { conversation: { id: number } }) =>
      conversation.id === conversationId
  );
}

function saved({ id, upload }: { id: number; upload: { id: string } }) {
  return {
    libraryId: id,
    mimeType: 'image/png',
    name: 'draw.png',
    size: png.byteLength,
    uploadId: upload.id,
  };
}

function note({ id }: { id: number }) {
  return `[Image draw.png, shown in the chat and saved to the library as id ${id}]`;
}

test('images from connectors are shown and land in the library', async () => {
  const headers = await connected([picture, 'Zm9v', picture]);

  const seen: string[] = [];

  script(
    toolCall('tool_search', { query: 'draw' }),
    toolCall('mcp__foo__draw', {}),
    shownImages(seen)
  );

  const id = await chat(headers, { content: 'foo' });

  const [first, second, ...others] = await newest(headers, id);

  expect({
    details: (await toolDetails(headers, id)).at(-1),
    others,
    output: (await toolOutputs(headers, id)).at(-1),
    seen,
  }).toEqual({
    details: { images: [saved(first), saved(second)] },
    others: [],
    output: `${note(first)}\n\n[image content]\n\n${note(second)}`,
    seen: [`image/png ${picture}`, `image/png ${picture}`],
  });
});

test('images from connectors a script uses stay out of the chat', async () => {
  const headers = await connected([picture]);

  script(
    toolCall('codemode', {
      code: 'text(await tools.mcp__foo__draw({}));',
    })
  );

  const id = await chat(headers, { content: 'foo' });

  expect({
    items: await newest(headers, id),
    output: (await toolOutputs(headers, id))[0]?.split('\n').at(-1),
  }).toEqual({ items: [], output: '[image content]' });
});

test('images that don’t fit in storage are left out', async () => {
  const { body } = await call(await signIn(), 'GET', '/auth/get-session');

  env.LAB_STORAGE_LIMIT = 0;

  const content = [
    { data: picture, mimeType: 'image/png', type: 'image' as const },
  ];

  expect(await keepPictures(body.user.id, 'foo', content)).toEqual({
    content,
    images: [],
  });
});
