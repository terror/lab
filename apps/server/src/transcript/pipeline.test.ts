import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import { schema } from '@lab/db';
import { MESSAGE_KIND } from '@lab/protocol/schemas';
import { expect, spyOn, test } from 'bun:test';
import { eq, sql } from 'drizzle-orm';

import { signIn } from '../../test/auth';
import { chat, create, settle } from '../../test/client';
import { db } from '../core/db';
import { harness } from '../core/harness';
import { FIRST_WORKSPACE } from '../core/workspaces';
import { entryPipeline } from './pipeline';

test('the backfill skips a row the database rejects and continues', async () => {
  const headers = await signIn();

  const [foo, bar] = [await create(headers), await create(headers)];

  const error = await db
    .execute(sql`select ${'baz'}::integer`)
    .catch((cause: unknown) => cause);

  const report = spyOn(console, 'error').mockImplementation(() => undefined);

  const saved = new Set<number>();

  let failing: number | undefined;

  await entryPipeline({
    keep: () => true,
    name: 'qux',
    rows: (entries) =>
      entries.map(({ conversationId, id }) => ({
        conversationId,
        entryId: id,
      })),
    store: async (rows) => {
      failing ??= rows.find(
        ({ conversationId }) => conversationId === foo
      )?.entryId;

      if (
        rows.some(
          ({ conversationId, entryId }) =>
            conversationId === foo && entryId === failing
        )
      ) {
        throw error;
      }

      for (const { conversationId } of rows) {
        saved.add(conversationId);
      }
    },
  }).backfill();

  expect({
    reports: report.mock.calls.flatMap(([message, failure]) =>
      typeof message === 'string' && message.startsWith('Skipped')
        ? [[message, String(failure)]]
        : []
    ),
    saved: [foo, bar].filter((id) => saved.has(id)),
  }).toEqual({
    reports: [
      [
        `Skipped entry ${failing} of conversation ${foo} in the qux pipeline`,
        'Error: Failed query: select $1::integer',
      ],
    ],
    saved: [foo, bar],
  });
});

test('a new message of a chat that is gone is skipped', async () => {
  const id = await create(await signIn());

  await settle();

  const conversation = await harness().conversation(id, BACKGROUND_CONTEXT);

  const table = schema.conversation;

  const [row] = await db
    .delete(table)
    .where(eq(table.id, id))
    .returning({ ownerId: table.ownerId, workspaceId: table.workspaceId });

  await db
    .insert(schema.conversationDeletion)
    .values({ id, workspaceId: FIRST_WORKSPACE, ...row });

  const report = spyOn(console, 'error').mockImplementation(() => undefined);

  const entry = await conversation?.commit(
    (tx) =>
      tx.appendEntry(id, {
        data: { files: [], text: 'foo' },
        kind: MESSAGE_KIND,
        model: [{ content: 'foo', role: 'user', timestamp: 0 }],
      }),
    BACKGROUND_CONTEXT
  );

  await settle();

  expect(report.mock.calls.map(([message]) => String(message))).toEqual([
    `Skipped entry ${entry?.id} of conversation ${id} in the history pipeline`,
  ]);
});

test('the backfill retries a row that failed for another reason', async () => {
  const headers = await signIn();

  const [foo, bar] = [await create(headers), await create(headers)];

  const error = new Error('baz');

  const report = spyOn(console, 'error').mockImplementation(() => undefined);

  const attempts: number[][] = [];

  const pipeline = entryPipeline({
    keep: () => true,
    name: 'quux',
    rows: (entries) =>
      entries.map(({ conversationId, id }) => ({
        conversationId,
        entryId: id,
      })),
    store: async (rows) => {
      const id = rows[0]?.conversationId;

      if (id === foo && attempts.length === 1) {
        throw error;
      }

      attempts.at(-1)?.push(...rows.map((row) => row.conversationId));
    },
  });

  for (const attempt of [[], []]) {
    attempts.push(attempt);

    await pipeline.backfill();
  }

  expect({
    reports: report.mock.calls,
    saved: attempts.map((ids) => [foo, bar].filter((id) => ids.includes(id))),
  }).toEqual({
    reports: [[`Stopped the quux backfill of conversation ${foo}`, error]],
    saved: [[bar], [foo]],
  });
});

test('a new row that could not be saved is tried again, at once and then later', async () => {
  const headers = await signIn();

  spyOn(console, 'error').mockImplementation(() => undefined);

  const saved = Promise.withResolvers<number[]>();

  const attempts: number[][] = [];

  const pipeline = entryPipeline({
    keep: () => true,
    name: 'corge',
    rows: (entries) =>
      entries.map(({ conversationId, id }) => ({
        conversationId,
        entryId: id,
      })),
    store: async (rows) => {
      const ids = rows.map(({ entryId }) => entryId);

      attempts.push(ids);

      if (attempts.length <= 2) {
        throw new Error('foo');
      }

      if (ids[0] === attempts[0]?.[0]) {
        saved.resolve(ids);
      }
    },
  });

  pipeline.start();

  await chat(headers, { content: 'bar' });

  await pipeline.flush();

  expect(attempts[0]).not.toHaveLength(0);

  expect([attempts[1], await saved.promise]).toEqual([
    attempts[0],
    attempts[0],
  ]);
});
