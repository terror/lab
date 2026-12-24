import { schema } from '@lab/db';
import { expect, test } from 'bun:test';
import { eq } from 'drizzle-orm';

import { signIn } from '../../test/auth';
import { call, chat, idle, raw, settle } from '../../test/client';
import app from '../app';
import { db } from '../core/db';
import { documentTypes } from '../schemas';
import { libraryPipeline } from './items';

type Item = Record<string, unknown> & { id: number; name: string };

function contents(items: Item[]) {
  return items.map(({ conversation, kind, mimeType, name, preview, size }) => ({
    conversation,
    kind,
    mimeType,
    name,
    preview,
    size,
  }));
}

test('attachments are collected into the library', async () => {
  const headers = await signIn();

  const { body } = await call(headers, 'POST', '/conversations', {
    attachments: [
      { data: 'Zm9v', mimeType: 'image/png', name: 'foo.png', type: 'image' },
      { name: 'bar.txt', text: 'bar', type: 'file' },
      { name: 'baz "qux".md', text: 'baz', type: 'file' },
    ],
    content: 'foo',
    model: { id: 'anthropic/claude-haiku-5.5', provider: 'vercel-ai-gateway' },
  });

  await idle(body.id);
  await settle();

  const recorded = await call(headers, 'GET', '/library');

  await db
    .delete(schema.libraryItem)
    .where(eq(schema.libraryItem.conversationId, body.id));

  await libraryPipeline.backfill();

  const library = await call(headers, 'GET', '/library');

  const conversation = { id: body.id, title: 'foo' };

  expect([contents(recorded.body.items), contents(library.body.items)]).toEqual(
    Array.from({ length: 2 }, () => [
      {
        conversation,
        kind: 'image',
        mimeType: 'image/png',
        name: 'foo.png',
        preview: null,
        size: 3,
      },
      {
        conversation,
        kind: 'file',
        mimeType: 'text/plain',
        name: 'bar.txt',
        preview: 'bar',
        size: 3,
      },
      {
        conversation,
        kind: 'file',
        mimeType: 'text/plain',
        name: 'baz "qux".md',
        preview: 'baz',
        size: 3,
      },
    ])
  );

  const page = async (query: string) => {
    const { body: result } = await call(headers, 'GET', `/library?${query}`);

    return {
      names: result.items.map(({ name }: Item) => name),
      next: result.next,
    };
  };

  const first = await page('limit=2');

  expect([
    first.names,
    await page(`limit=2&cursor=${first.next}`),
    await page('kind=file&search=QUX'),
  ]).toEqual([
    ['foo.png', 'bar.txt'],
    { names: ['baz "qux".md'], next: null },
    { names: ['baz "qux".md'], next: null },
  ]);

  const [image] = library.body.items;

  const response = await raw(headers, `/library/${image.id}?download=1`);

  expect({
    body: await response.text(),
    disposition: response.headers.get('content-disposition'),
    type: response.headers.get('content-type'),
  }).toEqual({
    body: 'foo',
    disposition: "attachment; filename*=UTF-8''foo.png",
    type: 'image/png',
  });
});

test('text extracted from a document downloads as a text file', async () => {
  const headers = await signIn();

  async function downloaded(name: string) {
    const { body } = await call(headers, 'POST', '/conversations', {
      attachments: [{ name, text: 'bar', type: 'file' }],
      content: 'baz',
    });

    await idle(body.id);
    await settle();

    const library = await call(headers, 'GET', `/library?search=${name}`);

    const [item] = library.body.items;

    const response = await raw(headers, `/library/${item.id}?download=1`);

    expect({
      body: await response.text(),
      disposition: response.headers.get('content-disposition'),
    }).toEqual({
      body: 'bar',
      disposition: `attachment; filename*=UTF-8''${name}.txt`,
    });
  }

  await downloaded('foo.docx');
  await downloaded('foo.pdf');
  await downloaded('foo.xlsx');
});

test('the library backfill resumes from its checkpoint', async () => {
  const headers = await signIn();

  const { body } = await call(headers, 'POST', '/conversations', {
    attachments: [{ name: 'foo.txt', text: 'bar', type: 'file' }],
    content: 'baz',
  });

  await idle(body.id);
  await settle();

  const remove = () =>
    db
      .delete(schema.libraryItem)
      .where(eq(schema.libraryItem.conversationId, body.id));

  const count = async () =>
    (
      await db
        .select({ id: schema.libraryItem.id })
        .from(schema.libraryItem)
        .where(eq(schema.libraryItem.conversationId, body.id))
    ).length;

  await remove();
  await libraryPipeline.backfill();

  const first = await count();

  await remove();
  await libraryPipeline.backfill();

  expect([first, await count()]).toEqual([1, 0]);
});

async function upload(headers: Headers, document: File) {
  const form = new FormData();

  form.set('document', document);
  form.set('thumbnail', new File(['bar'], 'bar.png', { type: 'image/png' }));

  const response = await app.request('/api/uploads', {
    body: form,
    headers,
    method: 'POST',
  });

  return {
    body: (await response.json()) as { error?: string; id?: string },
    status: response.status,
  };
}

test('uploaded pdfs keep their original and thumbnail', async () => {
  const headers = await signIn();

  const pdf = new File(['foobar'], 'foo.pdf', { type: 'application/pdf' });

  const [mine, theirs, rejected] = [
    await upload(headers, pdf),
    await upload(await signIn(), pdf),
    await upload(headers, new File(['foo'], 'foo.txt', { type: 'text/plain' })),
  ];

  const id = await chat(headers, {
    attachments: [
      { name: 'foo.pdf', text: 'baz', type: 'file', uploadId: mine.body.id },
      { name: 'bar.pdf', text: 'baz', type: 'file', uploadId: theirs.body.id },
    ],
    content: 'foo',
  });

  const { body } = await call(headers, 'GET', '/library');

  const [first, second] = (body.items as Item[]).filter(
    ({ conversation }) => (conversation as { id: number }).id === id
  );

  const read = async (path: string) => {
    const response = await raw(headers, path);

    return [
      response.status,
      response.headers.get('content-type'),
      await response.text(),
    ];
  };

  expect({
    download: await read(`/library/${first?.id}?download=1`),
    original: await read(`/library/${first?.id}/original`),
    size: first?.size,
    rejected,
    thumbnail: await read(`/library/${first?.id}/thumbnail`),
    unlinked: [
      second?.upload,
      (await raw(headers, `/library/${second?.id}/original`)).status,
    ],
    upload: first?.upload,
    uploaded: [
      await read(`/uploads/${mine.body.id}`),
      await read(`/uploads/${mine.body.id}/thumbnail`),
      (await raw(headers, `/uploads/${theirs.body.id}`)).status,
    ],
  }).toEqual({
    download: [200, 'application/pdf', 'foobar'],
    original: [200, 'application/pdf', 'foobar'],
    size: 6,
    rejected: {
      body: {
        error:
          '✖ Upload a PDF, Word or Excel file up to 20 MB\n  → at document',
      },
      status: 400,
    },
    thumbnail: [200, 'image/png', 'bar'],
    unlinked: [null, 404],
    uploaded: [
      [200, 'application/pdf', 'foobar'],
      [200, 'image/png', 'bar'],
      404,
    ],
    upload: { id: mine.body.id, mimeType: 'application/pdf', thumbnail: true },
  });
});

test('uploaded Word and Excel files must be zip files', async () => {
  const headers = await signIn();

  const results = await Promise.all(
    (['docx', 'xlsx'] as const).flatMap((extension) =>
      ['PK\u0003\u0004', '<foo>'].map(async (content) => {
        const { body, status } = await upload(
          headers,
          new File([content], `foo.${extension}`, {
            type: documentTypes[extension],
          })
        );

        const response = await raw(headers, `/uploads/${body.id}`);

        return [status, response.status, response.headers.get('content-type')];
      })
    )
  );

  expect(results).toEqual([
    [201, 200, documentTypes.docx],
    [400, 400, 'application/json'],
    [201, 200, documentTypes.xlsx],
    [400, 400, 'application/json'],
  ]);
});

test('text with null characters still reaches the library and search', async () => {
  const headers = await signIn();

  const id = await chat(headers, {
    attachments: [{ name: 'foo\u0000.txt', text: 'bar\u0000', type: 'file' }],
    content: 'baz\u0000',
  });

  const [library, search] = await Promise.all([
    call(headers, 'GET', '/library'),
    call(headers, 'GET', '/search?q=baz'),
  ]);

  expect({
    library: contents(library.body.items),
    search: search.body.chats.map((found: { id: number }) => found.id),
  }).toEqual({
    library: [
      {
        conversation: { id, title: 'foo' },
        kind: 'file',
        mimeType: 'text/plain',
        name: 'foo.txt',
        preview: 'bar',
        size: 4,
      },
    ],
    search: [id],
  });
});

test('deleting a chat forever deletes the files uploaded to it', async () => {
  const headers = await signIn();

  const { body } = await upload(
    headers,
    new File(['foo'], 'foo.pdf', { type: 'application/pdf' })
  );

  const id = await chat(headers, {
    attachments: [
      { name: 'foo.pdf', text: 'bar', type: 'file', uploadId: body.id },
    ],
    content: 'baz',
  });

  await call(headers, 'DELETE', `/conversations/${id}`);

  await call(headers, 'DELETE', `/trash/conversation/${id}`);

  expect((await raw(headers, `/uploads/${body.id}`)).status).toBe(404);
});

test('deleting a chat forever keeps the files its branches still show', async () => {
  const headers = await signIn();

  const { body } = await upload(
    headers,
    new File(['foo'], 'foo.pdf', { type: 'application/pdf' })
  );

  const id = await chat(headers, {
    attachments: [
      { name: 'foo.pdf', text: 'bar', type: 'file', uploadId: body.id },
    ],
    content: 'baz',
  });

  const { body: entries } = await call(
    headers,
    'GET',
    `/conversations/${id}/entries?order=ascending`
  );

  const reply = (entries.items as { id: number; model?: { role: string }[] }[])
    .filter(({ model }) => model?.[0]?.role === 'assistant')
    .at(-1);

  const { body: branch } = await call(
    headers,
    'POST',
    `/conversations/${id}/branches`,
    { entryId: reply?.id, kind: 'retry' }
  );

  await settle(branch.id);

  const purge = async (chatId: number) => {
    await call(headers, 'DELETE', `/conversations/${chatId}`);

    await call(headers, 'DELETE', `/trash/conversation/${chatId}`);

    return {
      trash: (await call(headers, 'GET', '/trash')).body.items,
      upload: (await raw(headers, `/uploads/${body.id}`)).status,
    };
  };

  expect({
    original: await purge(id),
    branch: await purge(branch.id),
  }).toEqual({
    original: { trash: [], upload: 200 },
    branch: { trash: [], upload: 404 },
  });
});
