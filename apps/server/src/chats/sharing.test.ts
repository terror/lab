import {
  type FauxResponseFactory,
  fauxAssistantMessage,
} from '@earendil-works/pi-ai';
import { getCurrentTools } from '@earendil-works/pi-ai/utils/transcript';
import type { ConversationId } from '@earendil-works/pi-durable';
import { schema } from '@lab/db';
import { expect, test } from 'bun:test';
import { eq } from 'drizzle-orm';

import { signIn, signInAdmin } from '../../test/auth';
import { call, chat, create, raw, settle, upload } from '../../test/client';
import { script, toolCall } from '../../test/models';
import { db } from '../core/db';
import { extensions } from '../extensions';
import { readLibrary } from '../library/service';
import { sharedExtensions } from './sharing';

async function person() {
  const headers = await signIn();

  const { body } = await call(headers, 'GET', '/auth/get-session');

  return { headers, id: body.user.id as string };
}

type Person = Awaited<ReturnType<typeof person>>;

function share(owner: Person, people: Person[], body: object = {}) {
  return chat(owner.headers, {
    content: 'foo',
    people: people.map(({ id }) => id),
    ...body,
  });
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

async function status(
  headers: Headers,
  method: string,
  path: string,
  body?: unknown
) {
  const response = await raw(headers, path, method, body);

  await response.body?.cancel();

  return response.status;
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

async function itemIn(id: ConversationId) {
  const [item] = await db
    .select({ id: schema.libraryItem.id })
    .from(schema.libraryItem)
    .where(eq(schema.libraryItem.conversationId, id));

  return item?.id ?? 0;
}

test('people in a shared chat can read it but not write in it, and nobody else can open it', async () => {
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

  const writes: [string, string, unknown?][] = [
    ['POST', `${path}/messages`, { content: 'foo' }],
    ['POST', `${path}/abort`],
    ['POST', `${path}/compact`],
    ['POST', `${path}/retry`, {}],
    ['PATCH', path, { title: 'foo' }],
    ['PUT', `${path}/people`, { people: [] }],
    ['DELETE', path],
  ];

  const attempt = async ({ headers }: Person) => ({
    reads: new Set(
      await Promise.all(reads.map((read) => status(headers, 'GET', read)))
    ),
    writes: new Set(
      await Promise.all(
        writes.map(([method, target, body]) =>
          status(headers, method, target, body)
        )
      )
    ),
  });

  expect({
    former: await attempt(former),
    listed: await Promise.all([owner, member, former, outsider].map(listed)),
    member: await attempt(member),
    outsider: await attempt(outsider),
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
    delegated: ['tool_output_read', 'web_fetch', 'web_search'],
    informed: true,
    leaked: false,
    missing: ['lab.errors'],
    tools: [
      'artifact_create',
      'artifact_read',
      'artifact_state_read',
      'artifact_update',
      'ask_user',
      'codemode',
      'delegate',
      'image_generate',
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

test('an app in a shared chat can only show images from that chat', async () => {
  const [owner, member] = await Promise.all([person(), person()]);

  const hidden = await chat(member.headers, { content: 'foo', ...image });

  const id = await share(owner, [member], image);

  const [own, shared] = await Promise.all([itemIn(hidden), itemIn(id)]);

  expect(
    await Promise.all(
      [
        `/library/${own}?chat=${id}`,
        `/library/${own}?chat=${hidden}`,
        `/library/${shared}?chat=${id}`,
      ].map((path) => status(member.headers, 'GET', path))
    )
  ).toEqual([404, 200, 200]);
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

  const unread = async () =>
    Promise.all(
      [owner, member].map(
        async ({ headers }) =>
          (await call(headers, 'GET', '/conversations/shared')).body.chats[0]
            .unread
      )
    );

  const before = await unread();

  await call(member.headers, 'POST', `/conversations/${id}/read`);

  expect([before, await unread()]).toEqual([
    [true, true],
    [true, false],
  ]);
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

test('a private chat can’t be shared, and a shared chat’s messages can’t be changed', async () => {
  const [owner, member] = await Promise.all([person(), person()]);

  const hidden = await chat(owner.headers, { content: 'foo' });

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
    share: await call(owner.headers, 'PUT', `/conversations/${hidden}/people`, {
      people: [member.id],
    }),
  }).toEqual({
    branch: {
      body: { error: 'Messages in a shared chat can’t be changed' },
      status: 409,
    },
    self: { body: { error: 'Choose people who use Lab' }, status: 400 },
    share: { body: { error: 'This chat isn’t shared' }, status: 404 },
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

  expect({
    found,
    trashed: [await searched(member, 'foo'), await searched(member, 'bar')],
  }).toEqual({
    found: [
      { ...nothing, chats: [[id, null, [{ match: true, text: 'foo' }]]] },
      { ...nothing, chats: [[id, null, null]] },
      nothing,
      nothing,
    ],
    trashed: [nothing, nothing],
  });
});
