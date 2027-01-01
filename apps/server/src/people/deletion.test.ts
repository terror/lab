import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import type { ConversationId } from '@earendil-works/pi-durable';
import { schema } from '@lab/db';
import { userDocs } from '@lab/harness';
import { expect, spyOn, test } from 'bun:test';
import { eq, inArray } from 'drizzle-orm';

import { signIn, signInAdmin } from '../../test/auth';
import { call, chat, settle } from '../../test/client';
import { memoryProvider } from '../../test/computer';
import { script, toolCall } from '../../test/models';
import * as messages from '../chats/messages';
import * as connections from '../connectors/connections';
import { db } from '../core/db';
import * as engine from '../core/harness';
import { conversationOwner } from '../core/records';
import { changeUserDoc, readUserDoc } from '../core/user-docs';
import { useSandboxProvider } from '../sandbox/active-provider';
import * as sandbox from '../sandbox/service';
import { clearDeleted, deleteAccount } from './deletion';

function pendingFor(id: string) {
  return db.$count(schema.accountDeletion, eq(schema.accountDeletion.id, id));
}

test('a chat started while its account is deleted is still purged from storage', async () => {
  const headers = await signIn();

  const started: ConversationId[] = [];

  spyOn(engine, 'abortChats').mockImplementationOnce(async () => {
    started.push(await chat(headers, { content: 'foo' }));
  });

  await call(headers, 'DELETE', '/profile');

  expect(
    await db
      .select({ id: schema.conversationDeletion.id })
      .from(schema.conversationDeletion)
      .where(inArray(schema.conversationDeletion.id, started))
  ).toEqual(started.map((id) => ({ id })));

  expect(started).toHaveLength(1);
});

test('deleting an account removes its data and signs it out', async () => {
  const headers = await signIn();

  const id = await chat(headers, { content: 'foo' });

  const ownerId = (await conversationOwner(id)) ?? '';

  await call(headers, 'PATCH', '/memory', { instructions: 'bar' });

  const deleted = await call(headers, 'DELETE', '/profile');

  expect({
    after: (await call(headers, 'GET', '/conversations')).status,
    deleted,
    deletions: await db
      .select()
      .from(schema.conversationDeletion)
      .where(eq(schema.conversationDeletion.id, id))
      .then((rows) =>
        rows.map(({ id: chatId, ownerId: owner }) => [chatId, owner])
      ),
    memory: await engine
      .harness()
      .snapshot(userDocs.memory, ownerId, BACKGROUND_CONTEXT),
    users: await db
      .select({ id: schema.user.id })
      .from(schema.user)
      .where(eq(schema.user.id, ownerId)),
  }).toEqual({
    after: 401,
    deleted: { body: null, status: 204 },
    deletions: [[id, null]],
    memory: undefined,
    users: [],
  });
});

test('an account isn’t deleted while a chat can’t be stopped', async () => {
  const headers = await signIn();

  const ids = [
    await chat(headers, { content: 'foo' }),
    await chat(headers, { content: 'bar' }),
  ];

  const destroyed = spyOn(sandbox, 'destroyComputer');

  const stopping = spyOn(engine.harness(), 'conversation').mockRejectedValue(
    new Error('baz')
  );

  destroyed.mockClear();

  const refused = await call(headers, 'DELETE', '/profile');

  const asked = new Set(stopping.mock.calls.map(([id]) => id));

  stopping.mockRestore();

  expect({
    chats: (await call(headers, 'GET', '/conversations')).body.conversations
      .length,
    destroyed: destroyed.mock.calls,
    refused,
    stopped: ids.filter((id) => asked.has(id)),
  }).toEqual({
    chats: 2,
    destroyed: [],
    refused: {
      body: { error: 'Couldn’t finish that. Try again.' },
      status: 500,
    },
    stopped: ids,
  });
});

test('memories written while an account is deleted are removed too', async () => {
  const headers = await signIn();

  const { body } = await call(headers, 'GET', '/auth/get-session');

  const ownerId = body.user.id;

  await deleteAccount(body.user, {
    forget: async () => {
      await changeUserDoc(userDocs.memory, ownerId, (doc) => {
        doc.instructions = 'foo';
      });
    },
  });

  expect(await readUserDoc(userDocs.memory, ownerId)).toBeUndefined();
});

test('an account that can’t be deleted keeps its files, memory and connectors', async () => {
  const headers = await signIn();

  const { body } = await call(headers, 'GET', '/auth/get-session');

  await call(headers, 'PATCH', '/memory', { instructions: 'foo' });

  await db
    .insert(schema.connector)
    .values({ name: 'bar', ownerId: body.user.id, url: 'https://bar.com' });

  const destroyed = spyOn(sandbox, 'destroyComputer');

  const disconnected = spyOn(connections, 'removeConnector');

  const failed = deleteAccount(body.user, {
    forget: async () => {
      throw new Error('baz');
    },
  });

  await expect(failed).rejects.toThrow('baz');

  expect({
    calls: [...destroyed.mock.calls, ...disconnected.mock.calls],
    memory: (await call(headers, 'GET', '/memory')).body.instructions,
    pending: await pendingFor(body.user.id),
  }).toEqual({ calls: [], memory: 'foo', pending: 0 });
});

test('what’s left of a deleted account is cleared until it works, for at least a day', async () => {
  const headers = await signIn();

  const { body } = await call(headers, 'GET', '/auth/get-session');

  const { id } = body.user;

  const destroyed = spyOn(sandbox, 'destroyComputer').mockRejectedValue(
    new Error('foo')
  );

  const mine = () =>
    destroyed.mock.calls.filter(([ownerId]) => ownerId === id).length;

  const tomorrow = new Date(Date.now() + 25 * 3_600_000);

  const { status } = await call(headers, 'DELETE', '/profile');

  const after = [[mine(), await pendingFor(id)]];

  await clearDeleted(tomorrow);

  after.push([mine(), await pendingFor(id)]);

  destroyed.mockResolvedValue(undefined);

  await changeUserDoc(userDocs.memory, id, (doc) => {
    doc.instructions = 'bar';
  });

  await clearDeleted();

  const late = await readUserDoc(userDocs.memory, id);

  after.push([mine(), await pendingFor(id)]);

  await clearDeleted(tomorrow);

  after.push([mine(), await pendingFor(id)]);

  expect({ after, late, status }).toEqual({
    after: [
      [1, 1],
      [2, 1],
      [3, 1],
      [4, 0],
    ],
    late: undefined,
    status: 204,
  });
});

test('a message sent as its account is deleted can’t bring the computer back', async () => {
  const headers = await signIn();

  const id = await chat(headers, { content: 'foo' });

  const runs: string[] = [];

  useSandboxProvider({
    ...memoryProvider(),
    run: async (_computer, { command }) => {
      runs.push(command);

      return { exitCode: 0 };
    },
  });

  const deleted = new Array<number>();

  spyOn(messages, 'selectConnectors').mockImplementationOnce(async () => {
    deleted.push((await call(headers, 'DELETE', '/profile')).status);
  });

  script(toolCall('sandbox_exec', { command: 'bar' }));

  await call(headers, 'POST', `/conversations/${id}/messages`, {
    content: 'baz',
  });

  await settle(id);

  expect({ deleted, runs }).toEqual({ deleted: [204], runs: [] });
});

test('the admin account cannot be deleted', async () => {
  expect(await call(await signInAdmin(), 'DELETE', '/profile')).toEqual({
    body: { error: 'The admin account can’t be deleted' },
    status: 403,
  });
});

test('chats purged before deleting an account are still purged from storage', async () => {
  const headers = await signIn();

  const id = await chat(headers, { content: 'foo' });

  await call(headers, 'DELETE', `/conversations/${id}`);
  await call(headers, 'DELETE', `/trash/conversation/${id}`);
  await call(headers, 'DELETE', '/profile');

  expect(
    await db
      .select({ id: schema.conversationDeletion.id })
      .from(schema.conversationDeletion)
      .where(eq(schema.conversationDeletion.id, id))
  ).toEqual([{ id }]);
});
