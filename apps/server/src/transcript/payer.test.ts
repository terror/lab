import type { ConversationId } from '@earendil-works/pi-durable';
import { schema } from '@lab/db';
import { expect, test } from 'bun:test';
import { and, eq } from 'drizzle-orm';

import {
  answer,
  call,
  chat,
  pendingToolCall,
  settle,
  toolOutputs,
} from '../../test/client';
import { script, toolCall } from '../../test/models';
import { person, say } from '../../test/people';
import { chatState } from '../chats/activity';
import { db } from '../core/db';
import { blocked } from '../extensions';
import { usagePipeline } from '../usage/events';
import { charge, recordUsage } from '../usage/helpers';

const table = schema.usageEvent;

async function payers(id: ConversationId) {
  const rows = await db
    .select({ ownerId: table.ownerId })
    .from(table)
    .where(and(eq(table.conversationId, id), eq(table.kind, 'response')))
    .orderBy(table.entryId);

  return rows.map(({ ownerId }) => ownerId);
}

test('nobody pays for what a deleted person asked', async () => {
  const [owner, member] = await Promise.all([person(), person()]);

  const id = await chat(owner.headers, {
    content: '@Lab foo',
    people: [member.id],
  });

  await say(member, id, '@Lab bar');
  await settle(id);

  const before = await payers(id);

  await call(member.headers, 'DELETE', '/profile');

  await db.delete(schema.backfillCheckpoint);

  await usagePipeline.backfill();

  await recordUsage(
    id,
    charge({ cost: 1, kind: 'web', model: 'foo', provider: 'bar' })
  );

  const path = `/conversations/${id}`;

  const gone = {
    body: { error: 'The person who asked no longer uses Lab' },
    status: 403,
  };

  expect({
    before,
    charged: await db.$count(
      table,
      and(eq(table.conversationId, id), eq(table.kind, 'web'))
    ),
    compacted: await call(owner.headers, 'POST', `${path}/compact`),
    replayed: await payers(id),
    retried: await call(owner.headers, 'POST', `${path}/retry`, {}),
    stopped: await blocked(id),
  }).toEqual({
    before: [owner.id, member.id],
    charged: 0,
    compacted: gone,
    replayed: [owner.id],
    retried: gone,
    stopped: true,
  });

  await say(owner, id, '@Lab baz');
  await settle(id);

  expect({ payers: await payers(id), stopped: await blocked(id) }).toEqual({
    payers: [owner.id, owner.id],
    stopped: false,
  });
});

test('the owner answers what Lab asked a person who deleted their account', async () => {
  const [owner, member] = await Promise.all([person(), person()]);

  const id = await chat(owner.headers, { content: 'foo', people: [member.id] });

  script(toolCall('ask_user', { options: ['foo', 'bar'], question: 'baz' }));

  await say(member, id, '@Lab foo');

  const callId = await pendingToolCall(owner.headers, id);

  await call(member.headers, 'DELETE', '/profile');

  const { status } = await answer(owner.headers, id, callId, 'bar');

  await settle(id);

  const state = await chatState(id);

  const unpaid = await payers(id);

  await say(owner, id, '@Lab foo');
  await settle(id);

  expect({
    activity: state.activity,
    outputs: await toolOutputs(owner.headers, id),
    paid: await payers(id),
    status,
    unpaid,
  }).toEqual({
    activity: 'idle',
    outputs: [`The user answered: ${owner.name}: bar`],
    paid: [owner.id],
    status: 204,
    unpaid: [],
  });
});
