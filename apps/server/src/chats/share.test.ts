import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import {
  type FauxResponseFactory,
  fauxAssistantMessage,
  fauxThinking,
} from '@earendil-works/pi-ai';
import { AgentDoc } from '@earendil-works/pi-durable';
import { schema } from '@lab/db';
import { expect, spyOn, test } from 'bun:test';
import { eq } from 'drizzle-orm';

import {
  call,
  chat,
  entries,
  pendingToolCall,
  settle,
  toolDetails,
  toolOutputs,
} from '../../test/client';
import { script, toolCall } from '../../test/models';
import { type Person, news, person, say, status } from '../../test/people';
import { db } from '../core/db';
import { harness } from '../core/harness';
import { models } from '../models/models';
import { HANDOFF_KIND } from '../transcript/message-entry';

function share(owner: Person, id: number, people: Person[]) {
  return call(owner.headers, 'PUT', `/conversations/${id}/people`, {
    people: people.map((other) => other.id),
  });
}

function hearing() {
  const heard: string[] = [];

  const hear = (next: ReturnType<typeof fauxAssistantMessage>) =>
    (({ messages }) => {
      heard.push(JSON.stringify(messages));

      return next;
    }) satisfies FauxResponseFactory;

  return { hear, heard };
}

test('sharing a private chat shares all of it, but nothing else of its owner', async () => {
  const [owner, member] = await Promise.all([person(), person()]);

  await call(owner.headers, 'POST', '/memory', { text: 'secret' });
  await call(owner.headers, 'PATCH', '/memory', { instructions: 'secret' });

  const { hear, heard } = hearing();

  script(
    hear(toolCall('codemode', { code: "store('foo', 'corge')" })),
    toolCall('plan_update', { steps: [{ status: 'pending', text: 'bar' }] }),
    toolCall('delegate', { tasks: [{ prompt: 'bar', title: 'baz' }] }),
    fauxAssistantMessage('grault'),
    fauxAssistantMessage([
      fauxThinking('garply'),
      { text: 'qux', type: 'text' },
    ])
  );

  const id = await chat(owner.headers, { content: 'foo' });

  const [delegated = { id: 0 }] = (
    await toolDetails(owner.headers, id)
  ).flatMap(
    (details) => (details as { subagents?: { id: number }[] }).subagents ?? []
  );

  const before = await entries(owner.headers, id);

  const shared = await share(owner, id, [member]);

  await settle(id);

  const told = await news(member);

  script(
    hear(toolCall('codemode', { code: "return load('foo')" })),
    hear(fauxAssistantMessage('quux'))
  );

  await say(member, id, '@Lab baz');
  await settle(id);

  const read = async ({ headers }: Person) => ({
    entries: await entries(headers, id),
    subagent: await call(
      headers,
      'GET',
      `/conversations/${id}/subagents/${delegated.id}/entries`
    ),
    view: await call(headers, 'GET', `/conversations/${id}/view`),
  });

  const seen = await read(member);

  const own = await read(owner);

  const [alone, ...together] = heard;

  expect({
    kept: together.map((messages) =>
      ['foo', 'corge', 'garply', 'qux'].every((text) => messages.includes(text))
    ),
    leaked: [seen, ...together].map((value) =>
      JSON.stringify(value).includes('secret')
    ),
    outputs: (await toolOutputs(member.headers, id)).at(-1),
    private: alone?.includes('secret'),
    seen,
    shared: shared.status,
    told,
  }).toEqual({
    kept: [true, true],
    leaked: [false, false, false],
    outputs: expect.stringContaining('corge'),
    private: true,
    seen: {
      ...own,
      entries: [...before, ...own.entries.slice(before.length)],
      subagent: { ...own.subagent, status: 200 },
    },
    shared: 204,
    told: { chats: [], messages: [[owner.name, 'foo']] },
  });
});

test('Lab still knows what it summarized once a chat is shared', async () => {
  const [owner, member] = await Promise.all([person(), person()]);

  const id = await chat(owner.headers, { content: 'foo' });

  const conversation = await harness().conversation(id, BACKGROUND_CONTEXT);

  await conversation?.configure(
    { compaction: { keepRecentTokens: 1 } },
    BACKGROUND_CONTEXT
  );

  spyOn(models, 'completeSimple').mockResolvedValueOnce(
    fauxAssistantMessage('garply')
  );

  await call(owner.headers, 'POST', `/conversations/${id}/compact`);
  await settle(id);

  await share(owner, id, [member]);

  const { hear, heard } = hearing();

  script(hear(fauxAssistantMessage('qux')));

  await say(member, id, '@Lab baz');
  await settle(id);

  expect(heard.map((messages) => messages.includes('garply'))).toEqual([true]);
});

test('a chat is shared with someone, once Lab is done answering', async () => {
  const [owner, member] = await Promise.all([person(), person()]);

  script(toolCall('ask_user', { options: ['foo', 'bar'], question: 'baz' }));

  const { body } = await call(owner.headers, 'POST', '/conversations', {
    content: 'foo',
  });

  await pendingToolCall(owner.headers, body.id);

  expect([
    await share(owner, body.id, []),
    await share(owner, body.id, [owner]),
    await share(owner, body.id, [member]),
    await status(member.headers, 'GET', `/conversations/${body.id}`),
  ]).toEqual([
    { body: { error: 'Choose people who use Lab' }, status: 400 },
    { body: { error: 'Choose people who use Lab' }, status: 400 },
    {
      body: {
        error: 'Lab has to finish answering before you can share this chat',
      },
      status: 409,
    },
    404,
  ]);
});

test('a chat is only shared once, and only when everything about it is', async () => {
  const [owner, member] = await Promise.all([person(), person()]);

  const id = await chat(owner.headers, { content: 'foo' });

  const agent = () => harness().snapshot(AgentDoc, id, BACKGROUND_CONTEXT);

  const before = await agent();

  spyOn(db, 'transaction').mockRejectedValueOnce(new Error('foo'));

  const failed = await share(owner, id, [member]);

  const after = await agent();

  const shared = await Promise.all([
    share(owner, id, [member]),
    share(owner, id, [member]),
  ]);

  expect({
    after,
    handoffs: (await entries(owner.headers, id)).filter(
      ({ kind }) => kind === HANDOFF_KIND
    ).length,
    statuses: [failed, ...shared].map(({ status: code }) => code),
  }).toEqual({ after: before, handoffs: 1, statuses: [500, 204, 204] });
});

test('a chat counts as new from when it is shared', async () => {
  const [owner, member] = await Promise.all([person(), person()]);

  const id = await chat(owner.headers, { content: 'foo' });

  await share(owner, id, [member]);

  await call(owner.headers, 'PATCH', `/conversations/${id}`, { title: 'bar' });

  await settle(id);

  const [row] = await db
    .select({
      lastMessageAt: schema.conversation.lastMessageAt,
      sharedAt: schema.conversation.sharedAt,
    })
    .from(schema.conversation)
    .where(eq(schema.conversation.id, id));

  expect(row?.sharedAt).toEqual(row?.lastMessageAt);
});
