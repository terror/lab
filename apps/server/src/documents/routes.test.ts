import { schema } from '@lab/db';
import { documentTypes } from '@lab/protocol/schemas';
import { expect, test } from 'bun:test';
import { eq, inArray } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';

import { agent } from '../../test/agent';
import { idOf, signIn } from '../../test/auth';
import { branch, call, chat, raw, saying, upload } from '../../test/client';
import { workbook } from '../../test/office';
import { person } from '../../test/people';
import app from '../app';
import { db } from '../core/db';
import { isInConfinedChat } from './service';

async function send(
  headers: Headers,
  method: string,
  path: string,
  fields: Record<string, string>,
  text = 'foo'
) {
  const form = new FormData();

  form.set('content', new File([workbook, text], 'foo'));

  for (const [name, value] of Object.entries(fields)) {
    form.set(name, value);
  }

  const response = await app.request(`/api${path}`, {
    body: form,
    headers,
    method,
  });

  return {
    body: JSON.parse(await response.text()),
    status: response.status,
  };
}

async function attach(headers: Headers, body: object = {}) {
  const file = await upload(
    headers,
    new File([workbook], 'foo.xlsx', { type: documentTypes.xlsx })
  );

  const uploadId: string = file.body.id;

  const id = await chat(headers, {
    attachments: [{ name: 'foo.xlsx', text: 'foo', type: 'file', uploadId }],
    content: 'foo',
    ...body,
  });

  return { id, path: `/conversations/${id}/documents`, uploadId };
}

async function versions(headers: Headers, id: string) {
  const { body } = await call(headers, 'GET', `/documents/${id}`);

  return body.versions.map(
    ({ uploadId, version }: { uploadId: string; version: number }) => [
      version,
      uploadId,
    ]
  );
}

async function status(headers: Headers, path: string) {
  return (await raw(headers, path)).status;
}

test('each editing session saves one version, and a stale save is refused', async () => {
  const headers = await signIn();

  const { path, uploadId } = await attach(headers);

  const file = async () =>
    (await call(headers, 'GET', `${path}/${uploadId}`)).body;

  const { id, mimeType, versions: original } = await file();

  expect([id, mimeType, original.length, original[0].uploadId]).toEqual([
    null,
    documentTypes.xlsx,
    1,
    uploadId,
  ]);

  const session = randomUUID();

  const { body: created } = await send(headers, 'POST', path, {
    session,
    uploadId,
  });

  const document = `/documents/${created.id}`;

  const save = (base: string, during: string) =>
    send(headers, 'PUT', document, { base, session: during });

  const { body: again } = await save(created.uploadId, session);

  const next = randomUUID();

  const { body: later } = await save(again.uploadId, next);

  const refused = {
    body: {
      error:
        'Someone else changed this file. Open it again to see the latest version.',
    },
    status: 409,
  };

  expect([
    await save(again.uploadId, session),
    await send(headers, 'POST', path, { session, uploadId }),
  ]).toEqual([refused, refused]);

  const { body: apart } = await send(headers, 'PUT', document, {
    apart: 'true',
    base: later.uploadId,
    session: next,
  });

  const { body: restored } = await call(
    headers,
    'POST',
    `${document}/restore`,
    {
      version: 1,
    }
  );

  expect(restored).toEqual({
    savedAt: expect.any(String),
    uploadId,
    version: 5,
  });

  expect(await versions(headers, created.id)).toEqual([
    [5, uploadId],
    [4, apart.uploadId],
    [3, later.uploadId],
    [2, again.uploadId],
    [1, uploadId],
  ]);

  expect((await call(headers, 'GET', path)).body).toEqual({
    documents: [
      {
        id: created.id,
        name: 'foo.xlsx',
        original: uploadId,
        uploadId,
        version: 5,
      },
    ],
  });

  expect((await file()).id).toBe(created.id);

  expect(await status(headers, `/uploads/${created.uploadId}`)).toBe(404);
});

test('the original and the newest versions are kept', async () => {
  const headers = await signIn();

  const { path, uploadId } = await attach(headers);

  const { body: created } = await send(headers, 'POST', path, {
    session: randomUUID(),
    uploadId,
  });

  await db.insert(schema.documentVersion).values(
    Array.from({ length: 49 }, (_, index) => ({
      documentId: created.id,
      number: index + 3,
      uploadId: created.uploadId,
    }))
  );

  await call(headers, 'POST', `/documents/${created.id}/restore`, {
    version: 1,
  });

  const kept = (await versions(headers, created.id)).map(
    ([number]: [number]) => number
  );

  expect([kept.length, kept.at(0), kept.at(-2), kept.at(-1)]).toEqual([
    51, 52, 3, 1,
  ]);
});

test('everyone in a chat can edit its files until it is deleted forever', async () => {
  const [owner, member, stranger] = [
    await signIn(),
    await signIn(),
    await signIn(),
  ];

  const { id, path, uploadId } = await attach(owner, {
    people: [await idOf(member)],
  });

  const { body: created } = await send(member, 'POST', path, {
    session: randomUUID(),
    uploadId,
  });

  const places = [`/documents/${created.id}`, `/uploads/${created.uploadId}`];

  const seen = async (headers: Headers) =>
    Promise.all(places.map((place) => status(headers, place)));

  expect({
    member: await seen(member),
    owner: await seen(owner),
    stranger: await seen(stranger),
  }).toEqual({ member: [200, 200], owner: [200, 200], stranger: [404, 404] });

  await call(owner, 'DELETE', `/conversations/${id}`);
  await call(owner, 'DELETE', `/trash/conversation/${id}`);

  expect({ member: await seen(member), owner: await seen(owner) }).toEqual({
    member: [404, 404],
    owner: [404, 404],
  });
});

test('a file someone else attached is kept when they are gone', async () => {
  const [owner, member] = [await signIn(), await signIn()];

  const memberId = await idOf(member);

  const id = await chat(owner, { content: 'foo', people: [memberId] });

  const { body: file } = await upload(
    member,
    new File([workbook], 'foo.xlsx', { type: documentTypes.xlsx })
  );

  await call(member, 'POST', `/conversations/${id}/messages`, {
    attachments: [
      { name: 'foo.xlsx', text: 'foo', type: 'file', uploadId: file.id },
    ],
    content: 'foo',
  });

  const { body: created } = await send(
    member,
    'POST',
    `/conversations/${id}/documents`,
    { session: randomUUID(), uploadId: file.id }
  );

  await db.delete(schema.user).where(eq(schema.user.id, memberId));

  const { body } = await call(owner, 'GET', `/documents/${created.id}`);

  expect(
    body.versions.map(
      ({ author, version }: { author: unknown; version: number }) => [
        version,
        author,
      ]
    )
  ).toEqual([
    [2, null],
    [1, null],
  ]);
});

test('the same file in another chat is edited apart, and a fork shares it', async () => {
  const headers = await signIn();

  const { id, path, uploadId } = await attach(headers);

  const other = await chat(headers, {
    attachments: [{ name: 'foo.xlsx', text: 'foo', type: 'file', uploadId }],
    content: 'foo',
  });

  const fork = await branch(headers, id, { kind: 'fork' });

  const { body: created } = await send(headers, 'POST', path, {
    session: randomUUID(),
    uploadId,
  });

  const listed = async (chatId: number) =>
    (
      await call(headers, 'GET', `/conversations/${chatId}/documents`)
    ).body.documents.map((document: { id: string }) => document.id);

  expect([await listed(other), await listed(fork)]).toEqual([[], [created.id]]);
});

test('an edited file stays while a fork still shows it, and then goes with every version', async () => {
  const headers = await signIn();

  const { id, path, uploadId } = await attach(headers);

  const { body: created } = await send(headers, 'POST', path, {
    session: randomUUID(),
    uploadId,
  });

  const { body: saved } = await send(
    headers,
    'PUT',
    `/documents/${created.id}`,
    { base: created.uploadId, session: randomUUID() }
  );

  const fork = await branch(headers, id, { kind: 'fork' });

  const left = async () => ({
    document: await status(headers, `/documents/${created.id}`),
    uploads: await db.$count(
      schema.upload,
      inArray(schema.upload.id, [uploadId, created.uploadId, saved.uploadId])
    ),
  });

  const purge = async (chatId: number) => {
    await call(headers, 'DELETE', `/conversations/${chatId}`);
    await call(headers, 'DELETE', `/trash/conversation/${chatId}`);

    return left();
  };

  expect([await purge(id), await purge(fork)]).toEqual([
    { document: 200, uploads: 3 },
    { document: 404, uploads: 0 },
  ]);
});

test('only Office files can be edited', async () => {
  const headers = await signIn();

  const { body: file } = await upload(headers);

  const id = await chat(headers, {
    attachments: [
      { name: 'foo.pdf', text: 'foo', type: 'file', uploadId: file.id },
    ],
    content: 'foo',
  });

  expect(
    await send(headers, 'POST', `/conversations/${id}/documents`, {
      session: randomUUID(),
      uploadId: file.id,
    })
  ).toEqual({
    body: { error: 'Only Word, Excel and PowerPoint files can be edited.' },
    status: 400,
  });
});

test('commands show the versions of a document and go back to one', async () => {
  const headers = await signIn();

  const { path, uploadId } = await attach(headers);

  const say = saying(headers);

  const list = async () => say('document_list', 'GET', path);

  const empty = await list();

  const { body: created } = await send(headers, 'POST', path, {
    session: randomUUID(),
    uploadId,
  });

  const document = `/documents/${created.id}`;

  const numbers = async () =>
    (await say('document_versions', 'GET', document))
      .split('\n')
      .slice(1)
      .map((line) => line.split(' ')[0]);

  const goBack = async (version: number, by = say) =>
    by('document_go_back', 'POST', `${document}/restore`, { version });

  expect([
    empty,
    (await list()).split('\n')[1]?.split(/ {2,}/),
    await numbers(),
    await goBack(1),
    await numbers(),
    await goBack(9),
    await goBack(1, saying(await signIn())),
  ]).toEqual([
    'No documents were edited in this chat',
    [created.id, 'foo.xlsx', '2'],
    ['2', '1'],
    'Brought it back as version 3',
    ['3', '2', '1'],
    expect.stringMatching(/^{"error":/),
    '{"error":"Document not found"}',
  ]);
});

test('an agent can’t use documents of shared chats', async () => {
  const [owner, member] = await Promise.all([person(), person()]);

  const { id, path, uploadId } = await attach(owner.headers);

  const { body: created } = await send(owner.headers, 'POST', path, {
    session: randomUUID(),
    uploadId,
  });

  const document = created.id;

  const [mine, theirs] = await Promise.all([
    agent(owner.headers),
    agent(member.headers),
  ]);

  const seen = async (run: typeof mine) =>
    (
      await run('command_run', {
        command: 'document_versions',
        values: { document },
      })
    ).text;

  const alone = [await seen(mine), await seen(theirs)];

  await call(owner.headers, 'PUT', `/conversations/${id}/people`, {
    people: [member.id],
  });

  const back = await mine('command_run', {
    command: 'document_go_back',
    values: { document, version: 1 },
  });

  expect({
    alone,
    back: back.text,
    shared: [await seen(mine), await seen(theirs)],
  }).toEqual({
    alone: [expect.stringMatching(/^Version/), 'Document not found'],
    back: 'Document not found',
    shared: ['Document not found', 'Document not found'],
  });
});

test('documents of a temporary chat stay out of exports and commands', async () => {
  const headers = await signIn();

  const edited = async (body: object) => {
    const { path, uploadId } = await attach(headers, body);

    const { body: created } = await send(headers, 'POST', path, {
      session: randomUUID(),
      uploadId,
    });

    return String(created.id);
  };

  const kept = await edited({});
  const temporary = await edited({ temporary: true });

  const { body } = await call(headers, 'GET', '/profile/export');

  expect({
    confined: [await isInConfinedChat(kept), await isInConfinedChat(temporary)],
    documents: body.documents.map(({ id }: { id: string }) => id),
    uploads: body.uploads.length,
  }).toEqual({ confined: [false, true], documents: [kept], uploads: 2 });
});
