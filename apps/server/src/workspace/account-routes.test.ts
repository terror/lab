import { schema } from '@lab/db';
import { expect, test } from 'bun:test';
import { eq } from 'drizzle-orm';

import { signInAdmin } from '../../test/auth';
import { anotherWorkspace, call, create } from '../../test/client';
import { type Person, join, person } from '../../test/people';
import { db } from '../core/db';
import { workspaceSettings } from '../models/models';

async function owned({ headers, id: ownerId }: Person, workspaceId: number) {
  const [chat] = await db
    .update(schema.conversation)
    .set({ workspaceId })
    .where(eq(schema.conversation.id, await create(headers)))
    .returning({ id: schema.conversation.id });

  const [project] = await db
    .insert(schema.project)
    .values({ name: 'foo', ownerId, workspaceId })
    .returning({ id: schema.project.id });

  const [task] = await db
    .insert(schema.scheduledTask)
    .values({
      cron: '0 9 * * *',
      description: 'foo',
      ownerId,
      prompt: 'foo',
      timezone: 'UTC',
      title: 'foo',
      workspaceId,
    })
    .returning({ id: schema.scheduledTask.id });

  return { chat: chat!.id, project: project!.id, task: task!.id };
}

function found({ headers }: Person, items: Record<string, number>) {
  return Promise.all(
    Object.entries(items).map(async ([kind, id]) => {
      const { body } = await call(headers, 'GET', `/find?${kind}=${id}`);

      return body.workspace ?? body;
    })
  );
}

async function list(headers: Headers) {
  return (await call(headers, 'GET', '/workspaces')).body;
}

test('people see the workspaces they are active in', async () => {
  const [both, suspended, removed] = await Promise.all(
    Array.from({ length: 3 }, person)
  );

  await Promise.all([
    join(both!.id, { role: 'admin' }),
    join(suspended!.id, { suspendedAt: new Date() }),
    join(removed!.id, { removedAt: new Date() }),
  ]);

  const { name } = (await workspaceSettings(1))!;

  const first = { id: 1, name, role: 'member' };

  expect([
    await list(both!.headers),
    await list(suspended!.headers),
    await list(removed!.headers),
    await list(await signInAdmin()),
    await list(new Headers()),
  ]).toEqual([
    { workspaces: [first, { id: 2, name: 'foo', role: 'admin' }] },
    { workspaces: [first] },
    { workspaces: [first] },
    { workspaces: [{ ...first, role: 'admin' }] },
    { error: 'Sign in to use Lab' },
  ]);
});

test('an item is found only by people who may open it in its workspace', async () => {
  const [owner, stranger] = await Promise.all([person(), person()]);

  const here = await owned(owner, 1);
  const there = await owned(owner, await anotherWorkspace());

  const nowhere = Array.from({ length: 3 }, () => ({ error: 'Not found' }));

  expect([await found(owner, here), await found(owner, there)]).toEqual([
    [1, 1, 1],
    nowhere,
  ]);

  await join(owner.id);
  await join(stranger.id);

  expect([
    await found(owner, there),
    await found(stranger, there),
    await found(owner, { chat: 2 ** 40, project: 2 ** 40, task: 2 ** 40 }),
  ]).toEqual([[2, 2, 2], nowhere, nowhere]);

  await db
    .update(schema.workspaceMember)
    .set({ suspendedAt: new Date() })
    .where(eq(schema.workspaceMember.email, `${owner.id}@bar.test`));

  expect(await found(owner, there)).toEqual(nowhere);
});

test('a shared chat is found until it is trashed', async () => {
  const [owner, reader] = await Promise.all([person(), person()]);

  const id = await create(owner.headers);

  await call(owner.headers, 'PUT', `/conversations/${id}/people`, {
    people: [reader.id],
  });

  const shared = await found(reader, { chat: id });

  await call(owner.headers, 'DELETE', `/conversations/${id}`);

  expect([
    shared,
    await found(reader, { chat: id }),
    await found(owner, { chat: id }),
  ]).toEqual([[1], [{ error: 'Not found' }], [{ error: 'Not found' }]]);
});

test('one item is looked up at a time', async () => {
  const { headers } = await person();

  for (const query of ['', '?chat=1&task=1']) {
    expect(await call(headers, 'GET', `/find${query}`)).toEqual({
      body: { error: 'Name one chat, project or task' },
      status: 400,
    });
  }
});
