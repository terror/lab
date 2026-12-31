import { fauxAssistantMessage } from '@earendil-works/pi-ai';
import { schema } from '@lab/db';
import { afterEach, expect, test } from 'bun:test';
import { eq, inArray, sql } from 'drizzle-orm';

import { signIn } from '../../test/auth';
import {
  branch,
  call,
  chat,
  create,
  entries,
  saying,
  settle,
  upload,
} from '../../test/client';
import { memoryProvider } from '../../test/computer';
import { script, toolCall } from '../../test/models';
import { blocked, person } from '../../test/people';
import { projectAll } from '../chats/projections';
import { type Transaction, db, lockOwner } from '../core/db';
import { toConversationId, toEntryId } from '../core/ids';
import { historyPipeline } from '../history/pipeline';
import { table } from '../http/table';
import { libraryPipeline } from '../library/items';
import { useSandboxProvider } from '../sandbox/active-provider';

afterEach(() => {
  useSandboxProvider(undefined);
});

test('deleted conversations go to the trash until purged', async () => {
  const headers = await signIn();

  const [kept, restored, purged] = [
    await create(headers),
    await create(headers),
    await create(headers),
  ];

  await settle();

  for (const id of [restored, purged, kept]) {
    await call(headers, 'DELETE', `/conversations/${id}`);
  }

  const trashed = await call(headers, 'GET', '/trash');

  await call(headers, 'POST', `/trash/conversation/${restored}/restore`);

  const purge = await call(headers, 'DELETE', `/trash/conversation/${purged}`);

  const after = await call(headers, 'GET', '/trash');

  const hidden = await call(headers, 'GET', `/conversations/${kept}`);

  const emptied = await call(headers, 'DELETE', '/trash');

  const tombstones = await db
    .select({ id: schema.conversationDeletion.id })
    .from(schema.conversationDeletion)
    .where(inArray(schema.conversationDeletion.id, [kept, restored, purged]));

  expect({
    after: after.body.items.map(({ id }: { id: number }) => id),
    emptied: emptied.body,
    hidden,
    again: (await call(headers, 'DELETE', `/trash/conversation/${purged}`))
      .status,
    listed: (
      await call(headers, 'GET', '/conversations')
    ).body.conversations.map(({ id }: { id: number }) => id),
    purge,
    tombstones: tombstones.map(({ id }) => id).toSorted((a, b) => a - b),
    trash: (await call(headers, 'GET', '/trash')).body.items,
    trashed: trashed.body.items.map(
      ({ id, kind, title }: { id: number; kind: string; title: string }) => [
        id,
        kind,
        title,
      ]
    ),
  }).toEqual({
    after: [kept],
    again: 404,
    emptied: { chats: [kept], failed: 0 },
    hidden: { body: { error: 'Conversation not found' }, status: 404 },
    listed: [restored],
    purge: { body: { chats: [purged] }, status: 200 },
    tombstones: [kept, purged].toSorted((a, b) => a - b),
    trash: [],
    trashed: [
      [kept, 'conversation', 'foo'],
      [purged, 'conversation', 'foo'],
      [restored, 'conversation', 'foo'],
    ],
  });
});

test('a chat or project leaves the trash and can’t be restored while it is deleted forever', async () => {
  const headers = await signIn();

  const { body } = await call(headers, 'POST', '/projects', { name: 'foo' });

  const project = body.project.id;

  const id = await chat(headers, { content: 'bar' });

  const inside = await chat(headers, { content: 'baz', projectId: project });

  await call(headers, 'DELETE', `/conversations/${id}`);
  await call(headers, 'DELETE', `/projects/${project}`);

  const pending = [`conversation/${id}`, `project/${project}`];

  const restored = new Array<unknown>();

  const listings = new Array<unknown>();

  useSandboxProvider({
    ...memoryProvider(),
    remove: async () => {
      const { body: trash } = await call(headers, 'GET', '/trash');

      listings.push(trash.items.map((item: { id: number }) => item.id));

      restored.push(
        await call(headers, 'POST', `/trash/${pending.shift()}/restore`)
      );
    },
  });

  const purged = [
    await call(headers, 'DELETE', `/trash/conversation/${id}`),
    await call(headers, 'DELETE', `/trash/project/${project}`),
  ];

  const { body: listed } = await call(headers, 'GET', '/projects');

  const chats = [
    await call(headers, 'GET', `/conversations/${id}`),
    await call(headers, 'GET', `/conversations/${inside}`),
  ];

  expect({
    chats: chats.map(({ status }) => status),
    listings,
    projects: listed.projects,
    purged,
    restored,
  }).toEqual({
    chats: [404, 404],
    listings: [[project], []],
    projects: [],
    purged: [
      { body: { chats: [id] }, status: 200 },
      { body: { chats: [inside] }, status: 200 },
    ],
    restored: [
      { body: { error: 'Not in the Trash' }, status: 404 },
      { body: { error: 'Not in the Trash' }, status: 404 },
    ],
  });
});

test('a chat can’t move into a project that is being deleted', async () => {
  const headers = await signIn();

  const { body } = await call(headers, 'POST', '/projects', { name: 'foo' });

  const projectId = body.project.id;

  const id = await chat(headers, { content: 'bar' });

  const { moved } = await db.transaction(async (tx) => {
    await tx
      .update(schema.project)
      .set({ deletedAt: new Date() })
      .where(eq(schema.project.id, projectId));

    const pending = call(headers, 'PATCH', `/conversations/${id}`, {
      projectId,
    });

    await Bun.sleep(100);

    return { moved: pending };
  });

  const { status } = await moved;

  expect([
    status,
    await db
      .select({ projectId: schema.conversation.projectId })
      .from(schema.conversation)
      .where(eq(schema.conversation.id, id)),
  ]).toEqual([404, [{ projectId: null }]]);
});

test('a project can be restored while its owner is locked', async () => {
  const { headers, id: ownerId } = await person();

  const { body } = await call(headers, 'POST', '/projects', { name: 'foo' });

  const { id } = body.project;

  await call(headers, 'DELETE', `/projects/${id}`);

  const { restored } = await db.transaction(async (tx) => {
    await lockOwner(tx, ownerId);

    const pending = call(headers, 'POST', `/trash/project/${id}/restore`);

    await Bun.sleep(100);

    await tx
      .select({ id: schema.project.id })
      .from(schema.project)
      .where(eq(schema.project.id, id))
      .for('update');

    return { restored: pending };
  });

  expect((await restored).status).toBe(204);
});

function lockChat(tx: Transaction, id: number) {
  return tx
    .select({ id: schema.conversation.id })
    .from(schema.conversation)
    .where(eq(schema.conversation.id, toConversationId(id)))
    .for('update');
}

function lockProject(tx: Transaction, id: number) {
  return tx
    .select({ id: schema.project.id })
    .from(schema.project)
    .where(eq(schema.project.id, id))
    .for('update');
}

test('chats and projects can change while their owner is locked', async () => {
  const { headers, id: ownerId } = await person();

  const project = async () =>
    (await call(headers, 'POST', '/projects', { name: 'foo' })).body.project
      .id as number;

  const during = async (
    request: () => ReturnType<typeof call>,
    before: (tx: Transaction) => Promise<unknown>,
    after: (tx: Transaction) => Promise<unknown>
  ) => {
    const { pending } = await db.transaction(async (tx) => {
      await lockOwner(tx, ownerId);
      await before(tx);

      const started = request();

      await Bun.sleep(100);

      await after(tx);

      return { pending: started };
    });

    return (await pending).status;
  };

  const moved = await chat(headers, { content: 'bar' });

  const target = await project();

  const trashed = await project();

  const inside = await chat(headers, { content: 'baz', projectId: trashed });

  const purged = await chat(headers, { content: 'qux' });

  await call(headers, 'DELETE', `/conversations/${purged}`);

  expect([
    await during(
      () =>
        call(headers, 'PATCH', `/conversations/${moved}`, {
          projectId: target,
        }),
      (tx) => lockChat(tx, moved),
      (tx) => lockProject(tx, target)
    ),
    await during(
      () => call(headers, 'DELETE', `/projects/${trashed}`),
      (tx) => lockChat(tx, inside),
      (tx) => lockProject(tx, trashed)
    ),
    await during(
      () => call(headers, 'DELETE', `/trash/conversation/${purged}`),
      async () => undefined,
      (tx) => lockChat(tx, purged)
    ),
  ]).toEqual([204, 204, 200]);
});

test('a chat with a side chat can be restored while its owner’s account is deleted', async () => {
  const { headers } = await person();

  const id = await chat(headers, { content: 'foo' });

  await branch(headers, id, {
    content: 'bar',
    entryId: (await entries(headers, id)).at(-1)!.id,
    kind: 'side',
  });

  await call(headers, 'POST', `/conversations/${id}/messages`, {
    content: 'baz',
  });

  await settle(id);

  await call(headers, 'DELETE', `/conversations/${id}`);

  expect(
    await blocked(
      (tx) => lockChat(tx, id),
      [
        () => call(headers, 'POST', `/trash/conversation/${id}/restore`),
        () => call(headers, 'DELETE', '/profile'),
      ]
    )
  ).toEqual([204, 204]);
});

test('a project can be deleted forever while its owner’s account is deleted from a restored database', async () => {
  const { headers } = await person();

  const { body } = await call(headers, 'POST', '/projects', { name: 'foo' });

  const { id } = body.project;

  await call(headers, 'POST', `/projects/${id}/files`, {
    name: 'bar',
    text: 'baz',
  });

  await call(headers, 'DELETE', `/projects/${id}`);

  await db.execute(sql`
    alter table ${schema.project}
      drop constraint project_owner_id_user_id_fk,
      add constraint project_owner_id_user_id_fk
        foreign key (owner_id) references ${schema.user} (id) on delete cascade
  `);

  expect(
    await blocked(
      (tx) => lockProject(tx, id),
      [
        () => call(headers, 'DELETE', `/trash/project/${id}`),
        () => call(headers, 'DELETE', '/profile'),
      ]
    )
  ).toEqual([200, 204]);
});

test('a chat can be deleted forever while its messages are saved', async () => {
  const { headers, id: ownerId } = await person();

  const id = await chat(headers, { content: 'foo' });

  await call(headers, 'DELETE', `/conversations/${id}`);

  const { purged } = await db.transaction(async (tx) => {
    await tx
      .select({ id: schema.conversation.id })
      .from(schema.conversation)
      .where(eq(schema.conversation.id, id))
      .for('key share');

    const pending = call(headers, 'DELETE', `/trash/conversation/${id}`);

    await Bun.sleep(100);

    await tx.insert(schema.messageText).values({
      conversationId: id,
      createdAt: new Date(),
      entryId: toEntryId(2_000_000),
      ownerId,
      role: 'user',
      text: 'bar',
    });

    return { purged: pending };
  });

  expect((await purged).status).toBe(200);
});

test('a chat deleted forever keeps only what its branches show', async () => {
  const [{ headers, id: ownerId }, member] = [await person(), await person()];

  const attach = async (name: string) => {
    const { body } = await upload(headers);

    return {
      attachments: [{ name, text: name, type: 'file', uploadId: body.id }],
      content: name,
    };
  };

  const say = async (to: number, name: string) => {
    await call(
      headers,
      'POST',
      `/conversations/${to}/messages`,
      await attach(name)
    );

    await settle(toConversationId(to));

    return (await entries(headers, to)).at(-1)!.id;
  };

  const id = await chat(headers, await attach('foo'));

  const entryId = await say(id, 'bar');

  const retried = await branch(headers, id, { entryId, kind: 'retry' });
  const fork = await branch(headers, id, { entryId, kind: 'fork' });

  script(
    toolCall('artifact_create', { content: 'foo', id: 'bar', title: 'Bar' }),
    fauxAssistantMessage('foo')
  );

  await say(id, 'baz');
  await say(fork, 'qux');

  await call(headers, 'DELETE', `/conversations/${id}/artifacts/bar`);

  const nested = await branch(headers, fork, { kind: 'fork' });

  await call(headers, 'PUT', `/conversations/${id}/people`, {
    people: [member.id],
  });

  const purge = async (purged: number) => {
    await call(headers, 'DELETE', `/conversations/${purged}`);
    await call(headers, 'DELETE', `/trash/conversation/${purged}`);
  };

  const left = async () => {
    const { app, conversation, conversationMember, libraryItem, messageText } =
      schema;

    return {
      apps: (
        await db
          .select({ title: app.title })
          .from(app)
          .where(eq(app.conversationId, id))
      ).map(({ title }) => title),
      files: (
        await db
          .select({ name: libraryItem.name })
          .from(libraryItem)
          .where(eq(libraryItem.conversationId, id))
          .orderBy(libraryItem.entryId)
      ).map(({ name }) => name),
      messages: (
        await db
          .select({ text: messageText.text })
          .from(messageText)
          .where(eq(messageText.conversationId, id))
          .orderBy(messageText.entryId)
      ).map(({ text }) => text),
      people: await db.$count(
        conversationMember,
        eq(conversationMember.conversationId, id)
      ),
      titles: (
        await db
          .select({ title: conversation.title })
          .from(conversation)
          .where(eq(conversation.id, id))
      ).map(({ title }) => title),
      uploads: await db.$count(
        schema.upload,
        eq(schema.upload.ownerId, ownerId)
      ),
    };
  };

  const shown = {
    apps: [''],
    files: ['foo', 'bar'],
    messages: ['foo', 'foo', 'bar'],
    people: 0,
    titles: [null],
    uploads: 2,
  };

  await purge(id);

  const purged = await left();

  await historyPipeline.catchUp(id);
  await libraryPipeline.catchUp(id);
  await projectAll();

  const caughtUp = await left();

  await purge(fork);
  await purge(nested);

  const trimmed = await left();

  await purge(retried);

  expect([purged, caughtUp, trimmed, await left()]).toEqual([
    { ...shown, messages: [...shown.messages, 'foo'], uploads: 3 },
    { ...shown, messages: [...shown.messages, 'foo'], uploads: 3 },
    shown,
    { apps: [], files: [], messages: [], people: 0, titles: [], uploads: 0 },
  ]);
});

test('a project that can’t be deleted forever leaves its open chats alone', async () => {
  const headers = await signIn();

  const { body } = await call(headers, 'POST', '/projects', { name: 'foo' });

  const projectId = body.project.id;

  const id = await chat(headers, { content: 'bar', projectId });

  await call(headers, 'DELETE', `/projects/${projectId}`);

  await db
    .update(schema.conversation)
    .set({ deletedAt: null })
    .where(eq(schema.conversation.id, id));

  const removed = new Array<unknown>();

  useSandboxProvider({
    ...memoryProvider(),
    remove: async (...folder) => {
      removed.push(folder);
    },
  });

  const { status } = await call(
    headers,
    'DELETE',
    `/trash/project/${projectId}`
  );

  expect([status, removed]).toEqual([404, []]);
});

test('restoring waits for a delete that is finishing', async () => {
  const headers = await signIn();

  const { body } = await call(headers, 'POST', '/projects', { name: 'foo' });

  const project = body.project.id;

  const id = await chat(headers, { content: 'bar' });

  await call(headers, 'DELETE', `/conversations/${id}`);
  await call(headers, 'DELETE', `/projects/${project}`);

  const { conversation, conversationDeletion, project: projects } = schema;

  const restoring = await db.transaction(async (tx) => {
    await tx
      .update(conversation)
      .set({ projectId: null })
      .where(eq(conversation.id, id));

    await tx.delete(projects).where(eq(projects.id, project));

    const pending = [`conversation/${id}`, `project/${project}`].map((path) =>
      call(headers, 'POST', `/trash/${path}/restore`)
    );

    await Bun.sleep(100);

    await tx.insert(conversationDeletion).values({ id });

    return { pending };
  });

  const statuses = (await Promise.all(restoring.pending)).map(
    ({ status }) => status
  );

  expect(statuses).toEqual([404, 404]);
});

test('emptying the trash goes on past a chat it can’t delete', async () => {
  const headers = await signIn();

  const first = await chat(headers, { content: 'foo' });
  const stuck = await chat(headers, { content: 'bar' });
  const last = await chat(headers, { content: 'baz' });

  for (const id of [first, stuck, last]) {
    await call(headers, 'DELETE', `/conversations/${id}`);
  }

  useSandboxProvider({
    ...memoryProvider(),
    remove: async (_computer, path) => {
      if (path === `chats/${stuck}`) {
        throw new Error('foo');
      }
    },
  });

  const { body: emptied } = await call(headers, 'DELETE', '/trash');

  const { body: left } = await call(headers, 'GET', '/trash');

  expect({
    emptied,
    left: left.items.map(({ id }: { id: number }) => id),
  }).toEqual({ emptied: { chats: [last, first], failed: 1 }, left: [stuck] });

  expect(await saying(headers)('trash_empty', 'DELETE', '/trash')).toBe(
    '{"error":"Couldn’t delete 1 item. Try again later."}'
  );
});

test('commands say what happened to the Trash', async () => {
  const headers = await signIn();

  const say = saying(headers);

  const id = await create(headers);

  await settle(toConversationId(id));

  await call(headers, 'PATCH', `/conversations/${id}`, { title: 'foo' });

  const { body } = await call(headers, 'POST', '/projects', { name: 'bar' });

  const project = body.project.id;

  const trashed = async () => {
    await call(headers, 'DELETE', `/projects/${project}`);
  };

  await call(headers, 'DELETE', `/conversations/${id}`);

  await trashed();

  const chatPath = `/trash/conversation/${id}`;

  const projectPath = `/trash/project/${project}`;

  expect([
    await say('trash_list', 'GET', '/trash'),
    await say('project_restore', 'POST', `${projectPath}/restore`),
    await say('chat_restore', 'POST', `${chatPath}/restore`),
    await say('trash_list', 'GET', '/trash'),
  ]).toEqual([
    table(
      ['Number', 'Kind', 'Title'],
      [
        [String(project), 'Project', 'bar'],
        [String(id), 'Chat', 'foo'],
      ],
      ''
    ),
    `Restored project ${project}`,
    `Restored chat ${id}`,
    'The Trash is empty',
  ]);

  await call(headers, 'DELETE', `/conversations/${id}`);

  await trashed();

  expect([
    await say('chat_purge', 'DELETE', chatPath),
    await say('project_purge', 'DELETE', projectPath),
    await say('chat_restore', 'POST', `${chatPath}/restore`),
    await say('trash_empty', 'DELETE', '/trash'),
  ]).toEqual([
    `Deleted chat ${id} forever`,
    `Deleted project ${project} forever`,
    '{"error":"Not in the Trash"}',
    'Emptied the Trash',
  ]);
});
