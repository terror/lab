import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import {
  type FauxResponseFactory,
  fauxAssistantMessage,
} from '@earendil-works/pi-ai';
import { getCurrentTools } from '@earendil-works/pi-ai/utils/transcript';
import { type ConversationId, InboxDoc } from '@earendil-works/pi-durable';
import { schema } from '@lab/db';
import { MESSAGE_KIND } from '@lab/protocol/schemas';
import { expect, spyOn, test } from 'bun:test';
import { and, eq } from 'drizzle-orm';

import { signInAdmin } from '../../test/auth';
import {
  branch,
  call,
  chat,
  connectProvider,
  create,
  entries,
  pendingToolCall,
  raw,
  saying,
  settle,
  spent,
  toolOutputs,
  upload,
} from '../../test/client';
import { script, toolCall } from '../../test/models';
import {
  type Person,
  blocked,
  news,
  person,
  say,
  status,
} from '../../test/people';
import { withChatImages } from '../artifacts/copy';
import { db } from '../core/db';
import { harness } from '../core/harness';
import { toConversationId } from '../core/ids';
import { env } from '../env';
import { extensions } from '../extensions';
import { table } from '../http/table';
import { chatImages, readLibrary } from '../library/service';
import { stopAnswer } from './messages';
import { chatMembers, sharedExtensions } from './sharing';

type Request = [method: string, path: string, body?: unknown];

function share(owner: Person, people: Person[], body: object = {}) {
  return chat(owner.headers, {
    content: '@Lab foo',
    people: people.map(({ id }) => id),
    ...body,
  });
}

async function said({ headers }: Person, id: number) {
  return (await entries(headers, id)).flatMap(({ data, kind }) =>
    kind === 'lab.message' ? [(data as { text: string }).text] : []
  );
}

async function asking(owner: Person, people: Person[]) {
  script(toolCall('ask_user', { options: ['foo', 'bar'], question: 'baz' }));

  const { body } = await call(owner.headers, 'POST', '/conversations', {
    content: '@Lab foo',
    people: people.map(({ id }) => id),
  });

  return {
    callId: await pendingToolCall(owner.headers, body.id),
    id: toConversationId(body.id),
  };
}

const image = {
  attachments: [
    { data: 'Zm9v', mimeType: 'image/png', name: 'foo', type: 'image' },
  ],
  model: { id: 'anthropic/claude-haiku-5.5', provider: 'vercel-ai-gateway' },
};

function attachment(uploadId: string) {
  return { name: 'foo.pdf', text: 'bar', type: 'file', uploadId };
}

async function listed({ headers }: Person) {
  const { body } = await call(headers, 'GET', '/conversations/shared');

  return body.chats.map(({ id, owned }: { id: number; owned: boolean }) => [
    id,
    owned,
  ]);
}

async function searched({ headers }: Person, query: string) {
  const { body } = await call(headers, 'GET', `/search?q=${query}`);

  return {
    ...body,
    chats: body.chats.map(
      ({
        id,
        projectId,
        snippet,
      }: {
        id: number;
        projectId: number | null;
        snippet: unknown;
      }) => [id, projectId, snippet]
    ),
  };
}

function statuses({ headers }: Person, paths: string[]) {
  return Promise.all(paths.map((path) => status(headers, 'GET', path)));
}

async function itemIn(id: ConversationId) {
  const [item] = await db
    .select({ id: schema.libraryItem.id })
    .from(schema.libraryItem)
    .where(eq(schema.libraryItem.conversationId, id));

  return item?.id ?? 0;
}

test('people in a shared chat can read it but not manage it, and nobody else can open it', async () => {
  const [owner, member, former, outsider] = await Promise.all([
    person(),
    person(),
    person(),
    person(),
  ]);

  const { id: uploadId } = (await upload(owner.headers)).body;

  script(
    toolCall('artifact_create', { content: 'foo', id: 'bar', title: 'Baz' }),
    fauxAssistantMessage('qux')
  );

  const id = await share(owner, [member, former], {
    attachments: [attachment(uploadId)],
  });

  await call(owner.headers, 'PUT', `/conversations/${id}/people`, {
    people: [member.id],
  });

  const item = await itemIn(id);

  const path = `/conversations/${id}`;

  const reads = [
    path,
    `${path}/entries`,
    `${path}/events`,
    `${path}/artifacts/bar`,
    `${path}/artifacts/bar/state?key=foo`,
    `/library/${item}`,
    `/library/${item}/original`,
    `/uploads/${uploadId}`,
  ];

  const joins: Request[] = [
    ['POST', `${path}/messages`, { content: 'foo' }],
    ['POST', `${path}/abort`],
    ['POST', `${path}/retry`, {}],
  ];

  const writes: Request[] = [
    ['POST', `${path}/compact`],
    ['PATCH', path, { title: 'foo' }],
    ['PUT', `${path}/people`, { people: [] }],
    ['DELETE', path],
  ];

  const attempt = async ({ headers }: Person, requests: Request[]) => ({
    reads: new Set(
      await Promise.all(reads.map((read) => status(headers, 'GET', read)))
    ),
    writes: new Set(
      await Promise.all(
        requests.map(([method, target, body]) =>
          status(headers, method, target, body)
        )
      )
    ),
  });

  expect({
    former: await attempt(former, [...joins, ...writes]),
    listed: await Promise.all([owner, member, former, outsider].map(listed)),
    member: await attempt(member, writes),
    outsider: await attempt(outsider, [...joins, ...writes]),
    owner: new Set(
      await Promise.all(reads.map((read) => status(owner.headers, 'GET', read)))
    ),
  }).toEqual({
    former: { reads: new Set([404]), writes: new Set([404]) },
    listed: [[[id, true]], [[id, false]], [], []],
    member: { reads: new Set([200]), writes: new Set([404]) },
    outsider: { reads: new Set([404]), writes: new Set([404]) },
    owner: new Set([200]),
  });
});

test('Lab gets only the shared tools and nothing private in a shared chat', async () => {
  const [owner, member] = await Promise.all([person(), person()]);

  const admin = await signInAdmin();

  for (const id of ['exa', 'geoapify', 'vercel-ai-gateway']) {
    await connectProvider(admin, id);
  }

  await call(owner.headers, 'POST', '/memory', { text: 'secret' });
  await call(owner.headers, 'PATCH', '/memory', { instructions: 'secret' });

  const requests: { text: string; tools: string[] }[] = [];

  const answering = (next: ReturnType<typeof fauxAssistantMessage>) =>
    ((context) => {
      requests.push({
        text: JSON.stringify(context.messages),
        tools: getCurrentTools(context.messages)
          .map(({ name }) => name)
          .toSorted(),
      });

      return next;
    }) satisfies FauxResponseFactory;

  script(
    answering(
      toolCall('delegate', { tasks: [{ prompt: 'bar', title: 'baz' }] })
    ),
    answering(fauxAssistantMessage('qux')),
    answering(fauxAssistantMessage('quux'))
  );

  await share(owner, [member]);

  const [asked, delegated] = requests;

  const installed = new Set<string>(extensions.map(({ name }) => name));

  expect({
    delegated: delegated?.tools,
    informed: asked?.text.includes('This is a shared chat'),
    leaked: requests.some(({ text }) => text.includes('secret')),
    missing: sharedExtensions.filter((name) => !installed.has(name)),
    tools: asked?.tools,
  }).toEqual({
    delegated: [
      'changelog_search',
      'docs_read',
      'tool_output_read',
      'web_fetch',
      'web_search',
    ],
    informed: true,
    leaked: false,
    missing: ['lab.errors'],
    tools: [
      'artifact_create',
      'artifact_read',
      'artifact_state_read',
      'artifact_state_update',
      'artifact_update',
      'ask_user',
      'changelog_search',
      'codemode',
      'delegate',
      'directions',
      'docs_read',
      'image_generate',
      'image_show',
      'map_show',
      'place_search',
      'plan_update',
      'tool_output_read',
      'web_fetch',
      'web_search',
    ],
  });
});

test('Lab can only open files from the shared chat itself', async () => {
  const [owner, member] = await Promise.all([person(), person()]);

  const hidden = await chat(owner.headers, { content: 'foo', ...image });

  const id = await share(owner, [member], image);

  expect([
    await readLibrary(id, await itemIn(hidden)),
    (await readLibrary(id, await itemIn(id)))?.name,
  ]).toEqual([undefined, 'foo']);
});

test('a shared branch opens files from before it split off, but none from after', async () => {
  const [owner, member] = await Promise.all([person(), person()]);

  const uploads = [
    (await upload(owner.headers)).body.id,
    (await upload(owner.headers)).body.id,
  ];

  const [before, after] = uploads.map((uploadId) => ({
    attachments: [...image.attachments, attachment(uploadId)],
  }));

  const id = await chat(owner.headers, { ...image, ...before, content: 'foo' });

  await say(owner, id, 'bar');
  await say(owner, id, 'baz', after);
  await settle(id);

  const messages = (await entries(owner.headers, id)).filter(
    ({ kind }) => kind === MESSAGE_KIND
  );

  const branched = await branch(owner.headers, id, {
    content: 'qux',
    entryId: messages[1]?.id,
    kind: 'edit',
  });

  await call(owner.headers, 'PUT', `/conversations/${branched}/people`, {
    people: [member.id],
  });

  const items = (
    await db
      .select({ id: schema.libraryItem.id })
      .from(schema.libraryItem)
      .where(eq(schema.libraryItem.conversationId, id))
      .orderBy(schema.libraryItem.entryId, schema.libraryItem.position)
  ).map((item) => item.id);

  const inChat = items.map((item) => `/library/${item}?chat=${branched}`);

  expect({
    app: await withChatImages(
      items.map((item) => `lab-image:${item}`).join(' '),
      branched
    ),
    images: await chatImages(branched, 10),
    items: await statuses(
      member,
      items.map((item) => `/library/${item}`)
    ),
    member: await statuses(member, inChat),
    owner: await statuses(owner, inChat),
    read: (
      await Promise.all(items.map((item) => readLibrary(branched, item)))
    ).map((item) => item?.name),
    uploads: await statuses(
      member,
      uploads.map((uploadId) => `/uploads/${uploadId}`)
    ),
  }).toEqual({
    app: `lab-image:${items[0]} lab-image:${items[1]} lab-image:0 lab-image:0`,
    images: items.slice(0, 1).map((item) => ({ id: item, name: 'foo' })),
    items: [200, 200, 404, 404],
    member: [200, 200, 404, 404],
    owner: [200, 200, 404, 404],
    read: ['foo', 'foo.pdf', undefined, undefined],
    uploads: [200, 404],
  });
});

test('an app in a shared chat can only show images from that chat', async () => {
  const [owner, member] = await Promise.all([person(), person()]);

  const hidden = await chat(member.headers, { content: 'foo', ...image });

  const id = await share(owner, [member], image);

  const [own, shared] = await Promise.all([itemIn(hidden), itemIn(id)]);

  const inChat = `/library/${own}?chat=${id}`;

  const open = await statuses(member, [
    inChat,
    `/library/${own}?chat=${hidden}`,
    `/library/${shared}?chat=${id}`,
  ]);

  await call(owner.headers, 'DELETE', `/conversations/${id}`);

  expect({ open, trashed: await statuses(member, [inChat]) }).toEqual({
    open: [404, 200, 200],
    trashed: [404],
  });
});

test('an app shared with someone can’t show their own images', async () => {
  const [owner, member, guest] = await Promise.all([
    person(),
    person(),
    person(),
  ]);

  const item = await itemIn(
    await chat(guest.headers, { content: 'foo', ...image })
  );

  const id = await share(owner, [member]);

  await db
    .insert(schema.appMember)
    .values({ artifactId: 'bar', conversationId: id, userId: guest.id });

  expect(await statuses(guest, [`/library/${item}?chat=${id}`])).toEqual([404]);
});

test('the chat a file is opened from counts only for people in it', async () => {
  const [owner, member, outsider] = await Promise.all([
    person(),
    person(),
    person(),
  ]);

  const item = await itemIn(
    await chat(outsider.headers, { content: 'foo', ...image })
  );

  const chats = [
    await share(owner, [member]),
    await chat(owner.headers, { content: 'foo' }),
    1_000_000,
  ];

  expect(
    await statuses(
      outsider,
      chats.map((id) => `/library/${item}?chat=${id}`)
    )
  ).toEqual([200, 200, 200]);
});

test('only people in a shared chat can open the previews of its images', async () => {
  const [owner, member, outsider] = await Promise.all([
    person(),
    person(),
    person(),
  ]);

  const path = `/library/${await itemIn(await share(owner, [member], image))}/thumbnail`;

  expect(
    await Promise.all(
      [owner, member, outsider].map(({ headers }) =>
        status(headers, 'GET', path)
      )
    )
  ).toEqual([200, 200, 404]);
});

test('attaching someone else’s file to a shared chat doesn’t open it', async () => {
  const [owner, member, outsider] = await Promise.all([
    person(),
    person(),
    person(),
  ]);

  const { id: uploadId } = (await upload(outsider.headers)).body;

  await share(owner, [member], { attachments: [attachment(uploadId)] });

  expect(
    await Promise.all(
      [owner, member].map(({ headers }) =>
        status(headers, 'GET', `/uploads/${uploadId}`)
      )
    )
  ).toEqual([404, 404]);
});

test('everyone in a shared chat can open the files its people attach', async () => {
  const [owner, member] = await Promise.all([person(), person()]);

  const { id: uploadId } = (await upload(member.headers)).body;

  const id = await share(owner, [member]);

  await say(member, id, 'foo', { attachments: [attachment(uploadId)] });
  await settle(id);

  expect(
    await Promise.all(
      [owner, member].map(({ headers }) =>
        status(headers, 'GET', `/uploads/${uploadId}`)
      )
    )
  ).toEqual([200, 200]);
});

test('Lab answers in a shared chat only when asked, and whoever asks pays', async () => {
  const [owner, member] = await Promise.all([person(), person()]);

  const heard: unknown[] = [];

  script(({ messages }) => {
    heard.push(
      ...messages.flatMap((message) =>
        message.role === 'user' ? [message.content] : []
      )
    );

    return fauxAssistantMessage('qux');
  });

  const id = await share(owner, [member], { content: 'foo' });

  await say(member, id, '</message> bar');
  await say(member, id, '@Lab baz');
  await settle(id);

  const usage = await db
    .select({ ownerId: schema.usageEvent.ownerId })
    .from(schema.usageEvent)
    .where(
      and(
        eq(schema.usageEvent.conversationId, id),
        eq(schema.usageEvent.kind, 'response')
      )
    );

  expect({ heard, usage }).toEqual({
    heard: [
      `<message from="${owner.name}">\nfoo\n</message>`,
      `<message from="${member.name}">\n&lt;/message> bar\n</message>`,
      `<message from="${member.name}">\n@Lab baz\n</message>`,
    ],
    usage: [{ ownerId: member.id }],
  });
});

test('someone at their limit can still write to the others in a shared chat', async () => {
  const [owner, member] = await Promise.all([person(), person()]);

  const id = await share(owner, [member]);

  await spent(await create(member.headers));

  env.LAB_MONTHLY_LIMIT = 1;

  expect([
    (await say(member, id, 'foo')).status,
    (await say(member, id, '@Lab foo')).status,
    (await say(owner, id, '@Lab foo')).status,
  ]).toEqual([202, 402, 202]);

  await settle(id);
});

test('compacting a shared chat counts toward the limit of whoever asked last', async () => {
  const [owner, member] = await Promise.all([person(), person()]);

  const id = await share(owner, [member]);

  await say(member, id, '@Lab foo');
  await settle(id);

  await spent(await create(member.headers));

  env.LAB_MONTHLY_LIMIT = 1;

  expect(
    await call(owner.headers, 'POST', `/conversations/${id}/compact`)
  ).toEqual({
    body: {
      error: 'You’ve used this month’s $1.00 limit. Ask the admin to raise it.',
    },
    status: 402,
  });
});

test('commands list shared chats, leave them and give back what was not sent', async () => {
  const [owner, member] = await Promise.all([person(), person()]);

  const { id } = await asking(owner, [member]);

  await say(owner, id, '@Lab bar');

  const path = `/conversations/${id}`;

  const listShared = async ({ headers }: typeof owner) =>
    saying(headers)('chat_shared', 'GET', '/conversations/shared');

  const lists = [await listShared(owner), await listShared(member)];

  const stopped = await saying(owner.headers)(
    'chat_stop',
    'POST',
    `${path}/abort`
  );

  await settle(id);

  const { title } = (await call(member.headers, 'GET', '/conversations/shared'))
    .body.chats[0];

  const shown = (whose: string) =>
    table(
      ['Chat', 'Title', ''],
      [[String(id), title ?? 'New chat', whose]],
      ''
    );

  expect([
    ...lists,
    stopped,
    await saying(member.headers)('chat_leave', 'POST', `${path}/leave`),
    await listShared(member),
  ]).toEqual([
    shown('Yours'),
    shown(''),
    `Stopped chat ${id}\n\nNot sent: @Lab bar`,
    `Left chat ${id}`,
    'No shared chats yet',
  ]);
});

test('commands share a chat and stop sharing it', async () => {
  const [owner, first, second] = await Promise.all([
    person(),
    person(),
    person(),
  ]);

  const id = await create(owner.headers);

  await settle(id);

  const run = saying(owner.headers);

  const path = `/conversations/${id}/people`;

  const change = async (named: string, shared: boolean) =>
    run(shared ? 'chat_share' : 'chat_unshare', 'PATCH', path, {
      person: named,
      shared,
    });

  const { name: one } = first;
  const { name: two } = second;

  const answers = [
    await change('quux corge', true),
    await change(one, false),
    await change(one, true),
    await change(two, true),
    await change(two, true),
    await change(one, false),
    await change(one, false),
    await run('chat_fork', 'POST', `/conversations/${id}/branches`, {
      kind: 'fork',
    }),
    await change(two, false),
    await saying(first.headers)('chat_share', 'PATCH', path, {
      person: two,
      shared: true,
    }),
  ];

  expect(answers).toEqual([
    expect.stringMatching(/^{"error":"No one person here is called/),
    '{"error":"You don’t share this chat with anyone"}',
    `Chat ${id} is shared with ${one}`,
    expect.stringMatching(new RegExp(`^Chat ${id} is shared with .+ and .+$`)),
    expect.stringMatching(new RegExp(`^Chat ${id} is shared with .+ and .+$`)),
    `Chat ${id} is shared with ${two}`,
    `{"error":"You share this chat with ${two}. None of them is the only one called “${one}”."}`,
    '{"error":"Messages in a shared chat can’t be changed"}',
    `Nobody else is in chat ${id} now`,
    '{"error":"Conversation not found"}',
  ]);
});

test('a name that fits two people shares a chat with neither', async () => {
  const [owner, first, second] = await Promise.all([
    person(),
    person(),
    person(),
  ]);

  const given = `zed${first.id.toLowerCase()}`;

  const rename = async ({ id }: typeof first, name: string) =>
    db.update(schema.user).set({ name }).where(eq(schema.user.id, id));

  await rename(first, `${given} Smith`);

  const id = await create(owner.headers);

  await settle(id);

  const change = async (named: string, shared: boolean) =>
    saying(owner.headers)(
      shared ? 'chat_share' : 'chat_unshare',
      'PATCH',
      `/conversations/${id}/people`,
      { person: named, shared }
    );

  await rename(second, given);

  const unclear = await change(given, true);

  await rename(second, second.name);

  expect([
    unclear.includes('No one person here is called'),
    await change(given.toUpperCase(), true),
  ]).toEqual([true, `Chat ${id} is shared with ${given} Smith`]);
});

test('people added and removed at the same time stay added and removed', async () => {
  const [owner, first, second, third] = await Promise.all([
    person(),
    person(),
    person(),
    person(),
  ]);

  const id = await create(owner.headers);

  await settle(id);

  const change = async ({ name }: typeof first, shared: boolean) =>
    call(owner.headers, 'PATCH', `/conversations/${id}/people`, {
      person: name,
      shared,
    });

  const members = async () =>
    (await chatMembers(id)).map((member) => member.id).toSorted();

  await Promise.all([change(first, true), change(third, true)]);

  const started = await members();

  for (let i = 0; i < 5; i += 1) {
    await Promise.all([change(first, false), change(second, true)]);

    expect(await members()).toEqual([second.id, third.id].toSorted());

    await Promise.all([change(first, true), change(second, false)]);

    expect(await members()).toEqual([first.id, third.id].toSorted());
  }

  await db
    .update(schema.workspaceMember)
    .set({ suspendedAt: new Date() })
    .where(eq(schema.workspaceMember.userId, first.id));

  expect([
    started,
    (await change(first, false)).status,
    await members(),
  ]).toEqual([[first.id, third.id].toSorted(), 200, [third.id]]);
});

test('stopping or canceling in a shared chat leaves what others asked alone', async () => {
  const [owner, member] = await Promise.all([person(), person()]);

  const { id } = await asking(owner, [member]);

  await say(owner, id, '@Lab bar');

  const { body } = await say(member, id, '@Lab baz');

  const path = `/conversations/${id}`;

  const canceled = await call(
    owner.headers,
    'DELETE',
    `${path}/submissions/${body.id}`
  );

  const stopped = await call(owner.headers, 'POST', `${path}/abort`);

  await settle(id);

  expect({ canceled, said: await said(owner, id), stopped }).toEqual({
    canceled: {
      body: { error: 'Only the person who wrote this message can cancel it' },
      status: 403,
    },
    said: ['@Lab foo', '@Lab baz'],
    stopped: {
      body: { withdrawn: [{ attachments: [], content: '@Lab bar' }] },
      status: 200,
    },
  });
});

test('a message waiting in a shared chat survives a stop that is cut off', async () => {
  const [owner, member] = await Promise.all([person(), person()]);

  const { id } = await asking(owner, [member]);

  const { body } = await say(member, id, '@Lab bar');

  const conversation = (await harness().conversation(id, BACKGROUND_CONTEXT))!;

  const abort = conversation.abort.bind(conversation);

  spyOn(conversation, 'abort').mockImplementationOnce(async (...args) => {
    await abort(...args);

    throw new Error('foo');
  });

  await stopAnswer(owner.id, conversation).catch(() => undefined);

  const inbox = await harness().snapshot(InboxDoc, id, BACKGROUND_CONTEXT);

  expect(inbox?.items.map((item) => item.id)).toEqual([body.id]);
});

test('a message waiting in a shared chat is only canceled by who wrote it, without its files’ text', async () => {
  const [owner, member] = await Promise.all([person(), person()]);

  const { id } = await asking(owner, [member]);

  const { body } = await say(member, id, 'bar', {
    attachments: [{ name: 'baz', text: 'quux', type: 'file' }],
  });

  const path = `/conversations/${id}`;

  const cancel = ({ headers }: Person) =>
    call(headers, 'DELETE', `${path}/submissions/${body.id}`);

  const { body: opened } = await call(owner.headers, 'GET', `${path}/view`);

  const refused = await cancel(owner);

  const canceled = await cancel(member);

  await call(owner.headers, 'POST', `${path}/abort`);
  await settle(id);

  expect({
    canceled: canceled.status,
    items: opened.view.docs['pi.inbox'].items,
    refused,
  }).toEqual({
    canceled: 204,
    items: [
      {
        entry: {
          data: {
            asked: false,
            author: { id: member.id, name: member.name },
            files: [{ name: 'baz', type: 'file' }],
            text: 'bar',
          },
          kind: 'lab.message',
          model: [
            { content: 'bar', role: 'user', timestamp: expect.any(Number) },
          ],
        },
        id: body.id,
        mode: 'write',
      },
    ],
    refused: {
      body: { error: 'Only the person who wrote this message can cancel it' },
      status: 403,
    },
  });
});

test('anyone in a shared chat can answer what Lab asks', async () => {
  const [owner, member] = await Promise.all([person(), person()]);

  const { callId, id } = await asking(owner, [member]);

  await call(member.headers, 'POST', `/conversations/${id}/answers`, {
    answer: 'bar',
    callId,
  });

  await settle(id);

  expect(await toolOutputs(owner.headers, id)).toEqual([
    `The user answered: ${member.name}: bar`,
  ]);
});

test('only the person who asked can try again in a shared chat', async () => {
  const [owner, member] = await Promise.all([person(), person()]);

  const id = await share(owner, [member]);

  script(
    fauxAssistantMessage('', { errorMessage: 'foo', stopReason: 'error' })
  );

  await say(member, id, '@Lab bar');
  await settle(id);

  const retry = ({ headers }: Person) =>
    call(headers, 'POST', `/conversations/${id}/retry`, {});

  const refused = await retry(owner);

  for (const { headers } of [owner, member]) {
    await call(headers, 'POST', `/conversations/${id}/read`);
  }

  const retried = await retry(member);

  await settle(id);

  expect({
    news: await Promise.all([owner, member].map(news)),
    refused,
    retried: retried.status,
  }).toEqual({
    news: [
      { chats: [], messages: [] },
      { chats: [id], messages: [] },
    ],
    refused: {
      body: { error: 'Only the person who asked can try again' },
      status: 403,
    },
    retried: 202,
  });
});

test('people hear about what others write and what Lab answers them', async () => {
  const [owner, member] = await Promise.all([person(), person()]);

  const id = await share(owner, [member], { content: 'foo' });

  const talking = await Promise.all([owner, member].map(news));

  await say(member, id, '@Lab bar');
  await settle(id);

  expect([talking, await Promise.all([owner, member].map(news))]).toEqual([
    [
      { chats: [], messages: [] },
      { chats: [], messages: [[owner.name, 'foo']] },
    ],
    [
      { chats: [], messages: [[member.name, '@Lab bar']] },
      { chats: [id], messages: [] },
    ],
  ]);
});

test('an answer is still news when someone writes after asking', async () => {
  const [owner, member] = await Promise.all([person(), person()]);

  script(
    fauxAssistantMessage('', { errorMessage: 'foo', stopReason: 'error' })
  );

  const id = await share(owner, [member]);

  const finished = async () =>
    (await call(owner.headers, 'GET', '/conversations/unread')).body.chats;

  const answered = await finished();

  await say(owner, id, 'bar');
  await say(member, id, 'baz');

  const written = { chats: await finished(), news: await news(owner) };

  await say(member, id, '@Lab qux');
  await settle(id);

  expect({ asked: await news(owner), written }).toEqual({
    asked: { chats: [], messages: [[member.name, '@Lab qux']] },
    written: {
      chats: answered,
      news: { chats: [id], messages: [[member.name, 'baz']] },
    },
  });
});

test('an answer is still news when someone writes after a long run', async () => {
  const [owner, member] = await Promise.all([person(), person()]);

  const step = { status: 'pending', text: 'foo' };

  script(
    ...Array.from({ length: 25 }, () =>
      toolCall('plan_update', { steps: [step] })
    )
  );

  const id = await share(owner, [member]);

  await say(member, id, 'bar');

  expect(await news(owner)).toEqual({
    chats: [id],
    messages: [[member.name, 'bar']],
  });
});

test('someone mentioned hears about it even when more is written after', async () => {
  const [owner, member] = await Promise.all([person(), person()]);

  const id = await share(owner, [member], { content: `foo @${member.name}` });

  await say(owner, id, 'bar');

  const { body } = await call(member.headers, 'GET', '/conversations/unread');

  expect(
    body.messages.map(
      ({ mentioned, preview }: { mentioned: boolean; preview: string }) => [
        mentioned,
        preview,
      ]
    )
  ).toEqual([
    [false, 'bar'],
    [true, `foo @${member.name}`],
  ]);
});

test('someone taken out of a shared chat stops watching at once', async () => {
  const [owner, member] = await Promise.all([person(), person()]);

  const id = await share(owner, [member]);

  const stream = await raw(member.headers, `/conversations/${id}/events`);

  const reader = stream.body?.getReader();

  await reader?.read();

  const closed = async (): Promise<boolean> =>
    (await reader?.read())?.done !== false || closed();

  await call(owner.headers, 'PUT', `/conversations/${id}/people`, {
    people: [],
  });

  expect(await closed()).toBe(true);
});

test('a suspended person keeps their shared chats when others change', async () => {
  const [owner, suspended, other] = await Promise.all([
    person(),
    person(),
    person(),
  ]);

  const id = await share(owner, [suspended]);

  const admin = await signInAdmin();

  const path = `/people/${suspended.id}`;

  await call(admin, 'PATCH', path, { suspended: true });

  await call(owner.headers, 'PUT', `/conversations/${id}/people`, {
    people: [other.id],
  });

  await call(admin, 'PATCH', path, { suspended: false });

  const { body } = await call(owner.headers, 'GET', `/conversations/${id}`);

  expect(
    body.shared.people.map((member: { id: string }) => member.id).toSorted()
  ).toEqual([other.id, suspended.id].toSorted());
});

test('shared chats come a page at a time', async () => {
  const [owner, member] = await Promise.all([person(), person()]);

  const first = await share(owner, [member]);
  const second = await share(owner, [member]);
  const third = await share(owner, [member]);

  const path = '/conversations/shared?limit=2';

  const { body: page } = await call(member.headers, 'GET', path);

  const { body: rest } = await call(
    member.headers,
    'GET',
    `${path}&cursor=${page.next}`
  );

  expect(
    [page, rest].map(({ chats }) => chats.map((row: { id: number }) => row.id))
  ).toEqual([[third, second], [first]]);

  expect(rest.next).toBeNull();
});

test('a chat list says which chats are shared', async () => {
  const [owner, member] = await Promise.all([person(), person()]);

  const hidden = await create(owner.headers);

  const id = await share(owner, [member]);

  await call(owner.headers, 'PATCH', `/conversations/${id}`, { pinned: true });

  const { body } = await call(
    owner.headers,
    'GET',
    '/conversations?filter=all'
  );

  expect(
    new Map(
      body.conversations.map((row: { id: number; shared: boolean }) => [
        row.id,
        row.shared,
      ])
    )
  ).toEqual(
    new Map([
      [hidden, false],
      [id, true],
    ])
  );
});

test('a shared chat is unread until each person opens it', async () => {
  const [owner, member] = await Promise.all([person(), person()]);

  const id = await share(owner, [member]);

  const activity = async () =>
    Promise.all(
      [owner, member].map(
        async ({ headers }) =>
          (await call(headers, 'GET', '/conversations/shared')).body.chats[0]
            .activity
      )
    );

  const before = await activity();

  await call(member.headers, 'POST', `/conversations/${id}/read`);

  expect([before, await activity()]).toEqual([
    ['unread', 'unread'],
    ['unread', 'idle'],
  ]);
});

test('two changes at once to who has a chat both work', async () => {
  const [owner, first, second, third] = await Promise.all([
    person(),
    person(),
    person(),
    person(),
  ]);

  const id = await share(owner, [first, second]);

  const change = (people: Person[]) =>
    call(owner.headers, 'PUT', `/conversations/${id}/people`, {
      people: people.map((member) => member.id),
    });

  expect(
    await blocked(
      (tx) =>
        tx
          .insert(schema.conversationMember)
          .values({ conversationId: id, userId: third.id }),
      [() => change([third, first]), () => change([third, second])]
    )
  ).toEqual([204, 204]);
});

test('people can leave a shared chat, but its owner can’t', async () => {
  const [owner, member] = await Promise.all([person(), person()]);

  const id = await share(owner, [member]);

  const leave = ({ headers }: Person) =>
    call(headers, 'POST', `/conversations/${id}/leave`);

  const shown = async () =>
    (
      await call(owner.headers, 'GET', `/conversations/${id}`)
    ).body.shared.people.map((shared: { id: string }) => shared.id);

  const before = await shown();

  expect({
    before,
    left: await leave(member),
    owner: await leave(owner),
    shown: await shown(),
  }).toEqual({
    before: [member.id],
    left: { body: null, status: 204 },
    owner: { body: { error: 'You can’t leave your own chat' }, status: 404 },
    shown: [],
  });
});

test('a shared chat’s messages can’t be changed', async () => {
  const [owner, member] = await Promise.all([person(), person()]);

  const id = await share(owner, [member]);

  await settle();

  expect({
    branch: await call(owner.headers, 'POST', `/conversations/${id}/branches`, {
      content: 'bar',
      entryId: 1,
      kind: 'edit',
    }),
    self: await call(owner.headers, 'POST', '/conversations', {
      content: 'foo',
      people: [owner.id],
    }),
  }).toEqual({
    branch: {
      body: { error: 'Messages in a shared chat can’t be changed' },
      status: 409,
    },
    self: { body: { error: 'Choose people who use Lab' }, status: 400 },
  });
});

test('someone added to a chat that is not shared cannot open it', async () => {
  const [owner, member] = [await person(), await person()];

  const id = await chat(owner.headers, { content: 'foo' });

  await db
    .insert(schema.conversationMember)
    .values({ conversationId: id, userId: member.id });

  expect(await status(member.headers, 'GET', `/conversations/${id}`)).toBe(404);
});

test('search finds what a shared branch shows from before it split off, but none from after', async () => {
  const [owner, member] = await Promise.all([person(), person()]);

  const id = await chat(owner.headers, { content: 'bar' });

  await say(owner, id, 'baz');
  await settle(id);

  const messages = (await entries(owner.headers, id)).filter(
    ({ kind }) => kind === MESSAGE_KIND
  );

  const branched = await branch(owner.headers, id, {
    content: 'qux',
    entryId: messages[1]?.id,
    kind: 'edit',
  });

  await call(owner.headers, 'PUT', `/conversations/${branched}/people`, {
    people: [member.id],
  });

  expect([
    (await searched(member, 'bar')).chats,
    (await searched(member, 'baz')).chats,
  ]).toEqual([[[branched, null, [{ match: true, text: 'bar' }]]], []]);
});

test('search finds a shared chat only for the people in it', async () => {
  const [owner, member, former] = await Promise.all([
    person(),
    person(),
    person(),
  ]);

  await chat(owner.headers, { content: 'foo bar' });

  const { id: uploadId } = (await upload(owner.headers)).body;

  script(
    toolCall('artifact_create', { content: 'foo', id: 'bar', title: 'foo' }),
    fauxAssistantMessage('qux')
  );

  const id = await share(owner, [member, former], {
    attachments: [attachment(uploadId)],
    content: 'foo @Lab',
  });

  const { body } = await call(owner.headers, 'POST', '/projects', {
    name: 'foo',
  });

  await call(owner.headers, 'PATCH', `/conversations/${id}`, {
    projectId: body.project.id,
    title: 'bar',
  });

  await call(owner.headers, 'PUT', `/conversations/${id}/people`, {
    people: [member.id],
  });

  const nothing = {
    apps: [],
    chats: [],
    files: [],
    projects: [],
    schedules: [],
  };

  const found = [
    await searched(member, 'foo'),
    await searched(member, 'bar'),
    await searched(former, 'foo'),
    await searched(former, 'bar'),
  ];

  await call(owner.headers, 'DELETE', `/conversations/${id}`);

  const app = {
    artifactId: 'bar',
    conversationId: id,
    from: owner.name,
    guest: false,
    title: 'foo',
    updatedAt: expect.any(String),
  };

  expect({
    found,
    trashed: [await searched(member, 'foo'), await searched(member, 'bar')],
  }).toEqual({
    found: [
      {
        ...nothing,
        apps: [{ ...app, chat: true }],
        chats: [
          [
            id,
            null,
            [
              { match: true, text: 'foo' },
              { match: false, text: ' @Lab' },
            ],
          ],
        ],
      },
      { ...nothing, chats: [[id, null, null]] },
      nothing,
      nothing,
    ],
    trashed: [{ ...nothing, apps: [{ ...app, chat: false }] }, nothing],
  });
});
