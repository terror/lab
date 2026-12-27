import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import { fauxAssistantMessage } from '@earendil-works/pi-ai';
import type { ConversationId } from '@earendil-works/pi-durable';
import { schema } from '@lab/db';
import { delegate, openHarness, purgeConversations } from '@lab/harness';
import { expect, test } from 'bun:test';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

import { script, toolCall } from '../../test/models';
import { models } from '../models/models';
import { db } from './db';
import { purgeDeleted } from './runtime';

const queries = [
  'select id from conversations order by id',
  'select distinct conversation_id as id from entries order by id',
  'select distinct conversation_id as id from tasks order by id',
  'select distinct conversation_id as id from submissions order by id',
];

function stored(path: string) {
  const database = new DatabaseSync(path);

  try {
    return queries.map((query) =>
      database
        .prepare(query)
        .all()
        .map(({ id }) => Number(id))
    );
  } finally {
    database.close();
  }
}

async function converse(harness: Awaited<ReturnType<typeof openHarness>>) {
  const conversation = await harness.createConversation(
    { ownership: { kind: 'ownerless' } },
    BACKGROUND_CONTEXT
  );

  await conversation.submit(
    { content: 'foo', type: 'input', whenBusy: 'followUp' },
    BACKGROUND_CONTEXT
  );

  await conversation.waitForIdle(BACKGROUND_CONTEXT);

  return conversation.id;
}

test('deleted conversations are purged from storage', async () => {
  const path = join(await mkdtemp(join(tmpdir(), 'lab-')), 'lab.sqlite');

  const first = await openHarness({
    models,
    extensions: [],
    path,
  });

  const keep = await converse(first);
  const drop = await converse(first);

  await first.close(BACKGROUND_CONTEXT);

  await db.delete(schema.conversationDeletion);

  await db.insert(schema.conversationDeletion).values({ id: drop });

  expect(await purgeDeleted(path)).toEqual([drop]);

  expect(stored(path)).toEqual([[keep], [keep], [keep], [keep]]);

  const second = await openHarness({
    models,
    extensions: [],
    path,
  });

  expect([
    (await second.conversation(keep, BACKGROUND_CONTEXT))?.id,
    await second.conversation(drop, BACKGROUND_CONTEXT),
  ]).toEqual([keep, undefined]);

  await second.close(BACKGROUND_CONTEXT);
});

test('subagents are purged with the chat that started them', async () => {
  const path = join(await mkdtemp(join(tmpdir(), 'lab-')), 'lab.sqlite');

  const harness = await openHarness({
    models,
    extensions: [
      delegate(
        async () => {},
        async () => []
      ),
    ],
    path,
  });

  script(
    toolCall('delegate', { tasks: [{ prompt: 'foo', title: 'bar' }] }),
    fauxAssistantMessage('baz'),
    fauxAssistantMessage('qux')
  );

  const conversation = await harness.createConversation(
    {
      agent: {
        model: {
          modelId: 'anthropic/claude-sonnet-5.5',
          provider: 'vercel-ai-gateway',
        },
      },
      ownership: { kind: 'ownerless' },
    },
    BACKGROUND_CONTEXT
  );

  await conversation.submit(
    { content: 'foo', type: 'input' },
    BACKGROUND_CONTEXT
  );

  await conversation.waitForIdle(BACKGROUND_CONTEXT);

  await harness.close(BACKGROUND_CONTEXT);

  expect([purgeConversations(path, [conversation.id]), stored(path)]).toEqual([
    [conversation.id, expect.any(Number)],
    [[], [], [], []],
  ]);
});

test('fork parents and missing stores are handled by the purge', async () => {
  const path = join(await mkdtemp(join(tmpdir(), 'lab-')), 'lab.sqlite');

  const harness = await openHarness({
    models,
    extensions: [],
    path,
  });

  const root = await converse(harness);

  const fork = async (parent: ConversationId) => {
    const conversation = await harness.conversation(parent, BACKGROUND_CONTEXT);

    const { items } = await conversation!.entries(
      { order: 'descending' },
      1,
      undefined,
      BACKGROUND_CONTEXT
    );

    const record = await conversation!.commit(
      (tx) =>
        tx.forkConversation(parent, items[0]!.id, {
          ownership: { kind: 'ownerless' },
        }),
      BACKGROUND_CONTEXT
    );

    return record.id;
  };

  const child = await fork(root);
  const grandchild = await fork(child);

  await harness.close(BACKGROUND_CONTEXT);

  expect([
    purgeConversations(path, [root, child]),
    stored(path)[0],
    purgeConversations(join(tmpdir(), 'missing', 'lab.sqlite'), [root]),
  ]).toEqual([[], [root, child, grandchild], [root]]);
});
