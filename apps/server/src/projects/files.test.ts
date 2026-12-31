import { fauxAssistantMessage } from '@earendil-works/pi-ai';
import { schema } from '@lab/db';
import { PROJECT_FILE_LIMIT } from '@lab/protocol/lengths';
import { expect, test } from 'bun:test';
import { eq } from 'drizzle-orm';

import { signIn } from '../../test/auth';
import {
  answer,
  answered,
  call,
  chat,
  settle,
  toolOutputs,
  untilAsked,
  upload,
} from '../../test/client';
import { prompts, script, toolCall } from '../../test/models';
import { person } from '../../test/people';
import { db, lockOwner } from '../core/db';
import { env } from '../env';
import { pruneUploads } from '../files/storage';

async function project(headers: Headers) {
  const { body } = await call(headers, 'POST', '/projects', { name: 'foo' });

  return body.project.id as number;
}

async function owner(id: number) {
  const [row] = await db
    .select({ ownerId: schema.project.ownerId })
    .from(schema.project)
    .where(eq(schema.project.id, id));

  return row?.ownerId ?? '';
}

function kept(id: string) {
  return db.$count(schema.upload, eq(schema.upload.id, id));
}

test('chats in a project can read its files and other chats cannot', async () => {
  const headers = await signIn();

  const id = await project(headers);

  const added = await call(headers, 'POST', `/projects/${id}/files`, {
    name: 'bar\n.txt',
    text: 'abcdef',
  });

  const file = added.body.file.id;

  const read = () =>
    script(
      toolCall('project_file_read', { id: file, length: 2, offset: 1 }),
      fauxAssistantMessage('baz')
    );

  prompts.length = 0;

  read();

  const inside = await chat(headers, { content: 'baz', projectId: id });

  const [prompt = {}] = prompts;

  read();

  const outside = await chat(headers, { content: 'baz' });

  expect({
    added,
    inside: await toolOutputs(headers, inside),
    listed: prompt.project?.split('\n\n').at(-1),
    outside: await toolOutputs(headers, outside),
  }).toEqual({
    added: {
      body: { file: { id: file, name: 'bar .txt', size: 6, uploadId: null } },
      status: 201,
    },
    inside: [
      'bar .txt\n\nbc\n\n[Showing characters 1–3 of 6. Call project_file_read with offset 3 to continue.]',
    ],
    listed: `The user added these files for every chat in the project. Read one with project_file_read when it could help:\n[${file}] bar .txt (6 bytes)\n</project>`,
    outside: [`No file in this project has the id ${file}.`],
  });
});

test('project files belong to one person and stop at a limit', async () => {
  const headers = await signIn();
  const stranger = await signIn();

  const id = await project(headers);

  const path = `/projects/${id}/files`;

  const foo = { name: 'foo', text: 'bar' };

  const { body } = await call(headers, 'POST', path, foo);

  const ownerId = await owner(id);

  await db.insert(schema.projectFile).values(
    Array.from({ length: PROJECT_FILE_LIMIT - 2 }, () => ({
      content: 'bar',
      name: 'foo',
      ownerId,
      projectId: id,
    }))
  );

  const refused = { body: { error: 'Project not found' }, status: 404 };

  expect([
    await call(stranger, 'GET', path),
    await call(stranger, 'POST', path, foo),
    await call(stranger, 'DELETE', `${path}/${body.file.id}`),
    await call(headers, 'POST', path, {
      ...foo,
      uploadId: (await upload(stranger)).body.id,
    }),
    (await call(headers, 'POST', path, foo)).status,
    await call(headers, 'POST', path, foo),
  ]).toEqual([
    refused,
    refused,
    refused,
    { body: { error: 'Upload not found' }, status: 400 },
    201,
    { body: { error: 'A project can have up to 20 files' }, status: 400 },
  ]);
});

test('an original stays while its project has it and goes when removed or purged', async () => {
  const headers = await signIn();

  const id = await project(headers);

  const add = async () => {
    const uploadId = (await upload(headers)).body.id;

    const { body } = await call(headers, 'POST', `/projects/${id}/files`, {
      name: 'foo',
      text: 'bar',
      uploadId,
    });

    return { id: body.file.id as number, uploadId };
  };

  const removed = await add();
  const purged = await add();

  await db
    .update(schema.upload)
    .set({ createdAt: new Date(0) })
    .where(eq(schema.upload.id, removed.uploadId));

  await pruneUploads(await owner(id));

  const used = await kept(removed.uploadId);

  await call(headers, 'DELETE', `/projects/${id}/files/${removed.id}`);

  const afterRemoval = [
    await kept(removed.uploadId),
    await kept(purged.uploadId),
  ];

  await call(headers, 'DELETE', `/projects/${id}`);
  await call(headers, 'DELETE', `/trash/project/${id}`);

  expect({
    afterPurge: await kept(purged.uploadId),
    afterRemoval,
    used,
  }).toEqual({ afterPurge: 0, afterRemoval: [0, 1], used: 1 });
});

test('project files count towards storage', async () => {
  const headers = await signIn();

  const id = await project(headers);

  env.LAB_STORAGE_LIMIT = 0.000_005;

  const add = async () =>
    (
      await call(headers, 'POST', `/projects/${id}/files`, {
        name: 'foo',
        text: 'bar',
      })
    ).status;

  expect([await add(), await add()]).toEqual([201, 413]);
});

test('Lab lists and adds project files, and deletes one only once you approve', async () => {
  const headers = await signIn();

  const id = await project(headers);

  await chat(headers, {
    attachments: [{ name: 'bar\n.txt', text: 'baz', type: 'file' }],
    content: 'foo',
  });

  const [item] = (await call(headers, 'GET', '/library')).body.items;

  script(
    toolCall('project_file_add', {
      name: 'foo\n.md',
      project_id: id,
      text: 'bar',
    }),
    toolCall('project_file_add', { library_id: item.id, project_id: id }),
    toolCall('project_file_add', { name: 'foo', project_id: id }),
    toolCall('project_file_add', {
      name: 'foo',
      project_id: 1_000_000,
      text: 'bar',
    }),
    toolCall('project_file_list', { project_id: id }),
    fauxAssistantMessage('qux')
  );

  const added = await toolOutputs(
    headers,
    await chat(headers, { content: 'foo' })
  );

  const files = async () =>
    (await call(headers, 'GET', `/projects/${id}/files`)).body.files;

  const [first, second] = await files();

  script(
    toolCall('project_file_delete', { id: first.id, project_id: id }, 'no'),
    toolCall('project_file_delete', { id: first.id, project_id: id }, 'yes'),
    toolCall('project_file_delete', { id: first.id, project_id: id }),
    fauxAssistantMessage('qux')
  );

  const deleted = await toolOutputs(
    headers,
    await answered(headers, [
      ['no', 'denied'],
      ['yes', 'approved'],
    ])
  );

  expect({ added, deleted, left: await files() }).toEqual({
    added: [
      `Added [${second.id}] foo .md to "foo".`,
      `Added [${first.id}] bar .txt to "foo".`,
      'Pass a name and text, or the library_id of a text file.',
      'Project not found',
      `[${first.id}] bar .txt (3 bytes)\n[${second.id}] foo .md (3 bytes)`,
    ],
    deleted: [
      'The user declined to delete this file.',
      `Deleted [${first.id}] bar .txt from "foo".`,
      'File not found',
    ],
    left: [second],
  });
});

test('a file is kept when its project goes to the Trash before you approve deleting it', async () => {
  const headers = await signIn();

  const id = await project(headers);

  await call(headers, 'POST', `/projects/${id}/files`, {
    name: 'foo',
    text: 'bar',
  });

  const files = async () =>
    (await call(headers, 'GET', `/projects/${id}/files`)).body.files;

  const [file] = await files();

  script(
    toolCall('project_file_delete', { id: file.id, project_id: id }, 'baz'),
    fauxAssistantMessage('qux')
  );

  const { body } = await call(headers, 'POST', '/conversations', {
    content: 'foo',
  });

  await untilAsked(headers, body.id, 'baz');
  await call(headers, 'DELETE', `/projects/${id}`);
  await answer(headers, body.id, 'baz', 'approved');
  await settle(body.id);

  const outputs = await toolOutputs(headers, body.id);

  await call(headers, 'POST', `/trash/project/${id}/restore`);

  expect({ files: await files(), outputs }).toEqual({
    files: [file],
    outputs: ['Project not found'],
  });
});

test('a file can be added while its owner is locked', async () => {
  const { headers, id: ownerId } = await person();

  const id = await project(headers);

  const { added } = await db.transaction(async (tx) => {
    await lockOwner(tx, ownerId);

    const pending = call(headers, 'POST', `/projects/${id}/files`, {
      name: 'foo',
      text: 'bar',
    });

    await Bun.sleep(100);

    await tx
      .select({ id: schema.project.id })
      .from(schema.project)
      .where(eq(schema.project.id, id))
      .for('update');

    return { added: pending };
  });

  expect((await added).status).toBe(201);
});
