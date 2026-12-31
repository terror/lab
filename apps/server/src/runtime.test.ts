import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import { fauxAssistantMessage } from '@earendil-works/pi-ai';
import type { ConversationId } from '@earendil-works/pi-durable';
import { schema } from '@lab/db';
import { delegate, openHarness, purgeConversations } from '@lab/harness';
import { expect, spyOn, test } from 'bun:test';
import { and, eq } from 'drizzle-orm';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

import { signIn } from '../test/auth';
import { chat, create, restart } from '../test/client';
import { script, toolCall } from '../test/models';
import { person } from '../test/people';
import app from './app';
import * as secrets from './core/credentials';
import { db } from './core/db';
import { harness } from './core/harness';
import { FIRST_WORKSPACE } from './core/workspaces';
import { models } from './models/models';
import {
  closeLabHarness,
  exitOnFailure,
  listen,
  openLabHarness,
  purgeDeleted,
  shutDown,
} from './runtime';
import { recordHelperUsage } from './usage/helpers';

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

async function converse(opened: Awaited<ReturnType<typeof openHarness>>) {
  const conversation = await opened.createConversation(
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

test('Lab doesn’t start while its keys can’t be read', async () => {
  spyOn(secrets, 'apiKey').mockRejectedValue(new Error('foo'));

  expect(await openLabHarness().catch(String)).toBe('Error: foo');
});

test('deleted conversations are purged from storage', async () => {
  const path = join(await mkdtemp(join(tmpdir(), 'lab-')), 'lab.sqlite');

  const first = await openHarness({
    catalog: models,
    hiddenTools: async () => new Set(),
    modelsFor: async () => models,
    extensions: [],
    path,
  });

  const keep = await converse(first);
  const drop = await converse(first);

  await first.close(BACKGROUND_CONTEXT);

  await db.delete(schema.conversationDeletion);

  await db
    .insert(schema.conversationDeletion)
    .values({ id: drop, workspaceId: FIRST_WORKSPACE });

  expect(await purgeDeleted(path)).toEqual([drop]);

  expect(stored(path)).toEqual([[keep], [keep], [keep], [keep]]);

  const second = await openHarness({
    catalog: models,
    hiddenTools: async () => new Set(),
    modelsFor: async () => models,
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

  const opened = await openHarness({
    catalog: models,
    hiddenTools: async () => new Set(),
    modelsFor: async () => models,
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

  const conversation = await opened.createConversation(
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

  await opened.close(BACKGROUND_CONTEXT);

  expect([purgeConversations(path, [conversation.id]), stored(path)]).toEqual([
    [conversation.id, expect.any(Number)],
    [[], [], [], []],
  ]);
});

test('fork parents and missing stores are handled by the purge', async () => {
  const path = join(await mkdtemp(join(tmpdir(), 'lab-')), 'lab.sqlite');

  const opened = await openHarness({
    catalog: models,
    hiddenTools: async () => new Set(),
    modelsFor: async () => models,
    extensions: [],
    path,
  });

  const root = await converse(opened);

  const fork = async (parent: ConversationId) => {
    const conversation = await opened.conversation(parent, BACKGROUND_CONTEXT);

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

  await opened.close(BACKGROUND_CONTEXT);

  expect([
    purgeConversations(path, [root, child]),
    stored(path)[0],
    purgeConversations(join(tmpdir(), 'missing', 'lab.sqlite'), [root]),
  ]).toEqual([[], [root, child, grandchild], [root]]);
});

test('shutting down saves what a shared chat used before the chats close', async () => {
  const [owner, guest] = [await person(), await person()];

  const id = await chat(owner.headers, {
    content: '@Lab foo',
    people: [guest.id],
  });

  const table = schema.usageEvent;

  spyOn(db.$client, 'close').mockResolvedValue(undefined);

  recordHelperUsage(id, 'artifact', {
    ...fauxAssistantMessage('foo'),
    model: 'bar',
  });

  await closeLabHarness();

  const saved = await db
    .select({ model: table.model })
    .from(table)
    .where(and(eq(table.conversationId, id), eq(table.kind, 'artifact')));

  await restart();

  expect(saved).toEqual([{ model: 'bar' }]);
});

test('the server exits when the chat engine fails, but not when it closes', async () => {
  const codes: number[] = [];

  const exit = (code: number) => codes.push(code);

  await exitOnFailure(Promise.resolve({ kind: 'closed' }), exit);
  await exitOnFailure(
    Promise.resolve({ error: new Error('foo'), kind: 'failed' }),
    exit
  );

  expect(codes).toEqual([1]);
});

test('a slow answer isn’t cut off after Bun’s usual ten seconds', () => {
  const serve = spyOn(Bun, 'serve').mockReturnValue(
    {} as Bun.Server<undefined>
  );

  listen('foo', app.fetch);

  expect(serve.mock.calls).toEqual([
    [{ fetch: app.fetch, hostname: 'foo', idleTimeout: 255 }],
  ]);
});

test('a request in flight at shutdown is answered before anything closes', async () => {
  const order: string[] = [];

  spyOn(harness(), 'close').mockImplementation(async () => {
    order.push('chats closed');
  });

  spyOn(db.$client, 'close').mockImplementation(async () => {
    order.push('database closed');
  });

  const started = Promise.withResolvers<void>();

  const server = Bun.serve({
    fetch: async () => {
      started.resolve();

      await Bun.sleep(100);

      order.push('answered');

      return new Response('foo');
    },
    port: 0,
  });

  const response = fetch(server.url);

  await started.promise;

  await shutDown(server, [
    async () => {
      order.push('jobs stopped');
    },
  ]);

  expect([await (await response).text(), order]).toEqual([
    'foo',
    ['answered', 'jobs stopped', 'chats closed', 'database closed'],
  ]);
});

test('an open chat doesn’t hold up a shutdown, and its stream ends cleanly', async () => {
  const headers = await signIn();

  const id = await create(headers);

  spyOn(harness(), 'close').mockResolvedValue(undefined);

  spyOn(db.$client, 'close').mockResolvedValue(undefined);

  const server = Bun.serve({ fetch: app.fetch, port: 0 });

  const response = await fetch(
    new URL(`/api/conversations/${id}/events`, server.url),
    { headers }
  );

  const ended = await Promise.race([
    Promise.all([response.text(), shutDown(server, [])]).then(([text]) => text),
    Bun.sleep(1_000),
  ]);

  expect(ended).toEndWith('\n\nretry: 1000\n\n');
});
