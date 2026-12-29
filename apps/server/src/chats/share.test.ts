import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import {
  type FauxResponseFactory,
  fauxAssistantMessage,
  fauxThinking,
} from '@earendil-works/pi-ai';
import {
  AssistantEntry,
  type ConversationId,
  type JsonObject,
  ToolResultEntry,
} from '@earendil-works/pi-durable';
import { schema } from '@lab/db';
import { templates } from '@lab/harness';
import { expect, test } from 'bun:test';
import { eq } from 'drizzle-orm';

import {
  call,
  chat,
  entries,
  pendingToolCall,
  settle,
  toolDetails,
  toolOutputs,
  upload,
} from '../../test/client';
import { script, toolCall } from '../../test/models';
import { type Person, news, person, say, status } from '../../test/people';
import { db } from '../core/db';
import { harness } from '../core/harness';

function share(owner: Person, id: number, people: Person[]) {
  return call(owner.headers, 'PUT', `/conversations/${id}/people`, {
    people: people.map((other) => other.id),
  });
}

const place = {
  address: 'secret',
  id: 'foo',
  latitude: 0,
  longitude: 0,
  name: 'secret',
};

async function mapped(id: ConversationId, places: JsonObject[]) {
  const conversation = await harness().conversation(id, BACKGROUND_CONTEXT);

  await conversation?.commit(async (tx) => {
    await tx.appendEntry(AssistantEntry, id, {
      model: [
        { ...toolCall('map_show', { places: ['foo'] }, 'map'), timestamp: 0 },
      ],
    });

    await tx.appendEntry(ToolResultEntry, id, {
      data: { diagnostics: [] },
      model: [
        {
          content: [{ text: 'secret', type: 'text' }],
          details: { places },
          isError: false,
          role: 'toolResult',
          timestamp: 0,
          toolCallId: 'map',
          toolName: 'map_show',
        },
      ],
    });
  }, BACKGROUND_CONTEXT);
}

test('sharing a private chat keeps what Lab looked up, thought and remembered private', async () => {
  const [owner, member] = await Promise.all([person(), person()]);

  const { id: uploadId } = (await upload(owner.headers)).body;

  await call(owner.headers, 'POST', '/memory', { text: 'secret' });

  script(
    toolCall('artifact_create', { content: 'foo', id: 'bar', title: 'Baz' }),
    toolCall('library_search', { query: 'secret' }),
    toolCall('codemode', { code: "store('foo', 'secret')" }),
    toolCall('delegate', { tasks: [{ prompt: 'secret', title: 'bar' }] }),
    fauxAssistantMessage('secret'),
    fauxAssistantMessage([
      fauxThinking('secret'),
      { text: 'qux', type: 'text' },
    ])
  );

  const id = await chat(owner.headers, {
    attachments: [{ name: 'foo.pdf', text: 'bar', type: 'file', uploadId }],
    content: 'foo',
  });

  await mapped(id, [{ ...place, here: true }]);

  const [delegated = { id: 0 }] = (
    await toolDetails(owner.headers, id)
  ).flatMap(
    (details) => (details as { subagents?: { id: number }[] }).subagents ?? []
  );

  const shared = await share(owner, id, [member]);

  await settle(id);

  const heard: string[] = [];

  const hear = (next: ReturnType<typeof fauxAssistantMessage>) =>
    (({ messages }) => {
      heard.push(JSON.stringify(messages));

      return next;
    }) satisfies FauxResponseFactory;

  const told = await news(member);

  const items = await entries(member.headers, id);

  const { body: view } = await call(
    member.headers,
    'GET',
    `/conversations/${id}/view`
  );

  script(
    hear(toolCall('codemode', { code: "return load('foo') ?? 'corge'" })),
    hear(fauxAssistantMessage('quux'))
  );

  await say(member, id, '@Lab baz');
  await settle(id);

  const handoff = templates.handoff({
    apps: [{ id: 'bar', title: 'Baz' }],
    cut: false,
    messages: [
      `<message from="${owner.name}">\nfoo\n\n<file name="foo.pdf">\nbar\n</file>\n</message>`,
      '<message from="Lab">\nqux\n</message>',
    ],
  });

  const subagent = `/conversations/${id}/subagents/${delegated.id}/entries`;

  expect({
    file: await status(member.headers, 'GET', `/uploads/${uploadId}`),
    handed: heard.map((messages) => messages.includes(JSON.stringify(handoff))),
    kept: JSON.stringify(await entries(owner.headers, id)).includes('secret'),
    leaked: JSON.stringify([items, view, heard]).includes('secret'),
    outputs: (await toolOutputs(member.headers, id)).at(-1),
    shared: shared.status,
    shown: items.flatMap(({ kind, model = [] }) =>
      kind === AssistantEntry.kind
        ? model.map(({ content }) =>
            (content as { name?: string; type: string }[]).map(
              ({ name, type }) => name ?? type
            )
          )
        : []
    ),
    subagent: await Promise.all(
      [owner, member].map(({ headers }) => status(headers, 'GET', subagent))
    ),
    told,
  }).toEqual({
    file: 200,
    handed: [true, true],
    kept: true,
    leaked: false,
    outputs: expect.stringContaining('corge'),
    shared: 204,
    shown: [['artifact_create'], [], [], [], ['text'], ['map_show']],
    subagent: [200, 404],
    told: { chats: [], messages: [[owner.name, 'foo']] },
  });
});

test('a map from before a chat is shared doesn’t say how far its places are', async () => {
  const [owner, member] = await Promise.all([person(), person()]);

  const id = await chat(owner.headers, { content: 'foo' });

  await mapped(id, [{ ...place, distance: 1 }]);
  await share(owner, id, [member]);

  expect(
    await Promise.all(
      [owner, member].map(({ headers }) => toolDetails(headers, id))
    )
  ).toEqual([[{ places: [{ ...place, distance: 1 }] }], [{ places: [place] }]]);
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
