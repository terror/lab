import { contentText, fauxAssistantMessage } from '@earendil-works/pi-ai';
import { expect, spyOn, test } from 'bun:test';

import { signIn } from '../../test/auth';
import { branch, call, create, entries, failTitle } from '../../test/client';
import { person } from '../../test/people';
import { harness } from '../core/harness';
import { models } from '../models/models';

async function started() {
  const headers = await signIn();

  const id = await create(headers);

  const items = await entries(headers, id);

  const after = items.at(-1)!.id;

  const side = await branch(headers, id, {
    content: '> foo\n\nbar',
    entryId: after,
    kind: 'side',
  });

  return { after, headers, id, items, side };
}

type Listed = { id: number };

async function listedIn(headers: Headers, query = '') {
  const { body } = await call(headers, 'GET', `/conversations${query}`);

  return body.conversations.map((chat: Listed) => chat.id);
}

async function summary(headers: Headers, id: number) {
  return (await call(headers, 'GET', `/conversations/${id}`)).body;
}

test('a side chat can be restored without the chat it came from', async () => {
  const { headers, id, side } = await started();

  await call(headers, 'DELETE', `/conversations/${id}`);

  const path = `/trash/conversation/${side}/restore`;

  expect([
    (await call(headers, 'POST', path)).status,
    (await call(headers, 'GET', `/conversations/${side}`)).status,
    (await call(headers, 'GET', `/conversations/${id}`)).status,
  ]).toEqual([204, 200, 404]);
});

test('a side chat knows the chat up to an answer and is listed once it is kept', async () => {
  const { after, headers, id, items, side } = await started();

  const { origin, sides } = await summary(headers, side);

  expect({
    entries: (await entries(headers, side)).slice(0, items.length),
    listed: await listedIn(headers),
    origin,
    sides: [(await summary(headers, id)).sides, sides],
    unchanged: await entries(headers, id),
  }).toEqual({
    entries: items,
    listed: [id],
    origin: { after, chat: { id, title: 'foo' }, kind: 'side' },
    sides: [[{ after, id: side, title: 'foo' }], []],
    unchanged: items,
  });

  await call(headers, 'PATCH', `/conversations/${side}`, { aside: false });

  expect([await listedIn(headers), (await summary(headers, id)).sides]).toEqual(
    [[side, id], [{ after, id: side, title: 'foo' }]]
  );
});

test('editing a message in a side chat keeps it too', async () => {
  const { headers, id, side } = await started();

  const asked = (await entries(headers, side)).findLast(
    ({ kind }) => kind === 'lab.message'
  )!;

  const edited = await branch(headers, side, {
    content: 'baz',
    entryId: asked.id,
    kind: 'edit',
  });

  expect(await listedIn(headers)).toEqual([edited, side, id]);
});

test('a side chat whose title can’t be asked for is still started', async () => {
  const conversationOf = harness().conversation.bind(harness());

  spyOn(harness(), 'conversation').mockImplementation(async (...args) => {
    const conversation = await conversationOf(...args);

    if (conversation) {
      const fork = conversation.fork.bind(conversation);

      spyOn(conversation, 'fork').mockImplementation(async (...at) =>
        failTitle(await fork(...at))
      );
    }

    return conversation;
  });

  const { after, headers, id, side } = await started();

  expect((await summary(headers, id)).sides).toEqual([
    { after, id: side, title: 'foo' },
  ]);
});

test('a side chat is titled from the answer it starts at', async () => {
  const headers = await signIn();

  const id = await create(headers);

  const complete = spyOn(models, 'completeSimple').mockResolvedValueOnce(
    fauxAssistantMessage('baz')
  );

  const side = await branch(headers, id, {
    content: 'bar',
    entryId: (await entries(headers, id)).at(-1)!.id,
    kind: 'side',
    model: { id: 'alibaba/qwen3-coder', provider: 'vercel-ai-gateway' },
  });

  const request = complete.mock.calls[0]?.[1];

  expect({
    answered: (await entries(headers, side)).at(-1)?.model?.[0]?.model,
    title: (await summary(headers, side)).title,
    transcript: contentText(request?.messages[0]?.content ?? '', '')
      .split('\n\n')
      .slice(0, 2),
  }).toEqual({
    answered: 'alibaba/qwen3-coder',
    title: 'baz',
    transcript: ['assistant: foo', 'user: bar'],
  });
});

test('a side chat needs something to say', async () => {
  const { after, headers, id } = await started();

  expect(
    await call(headers, 'POST', `/conversations/${id}/branches`, {
      content: ' ',
      entryId: after,
      kind: 'side',
    })
  ).toEqual({
    body: { error: 'A message needs text or an attachment' },
    status: 400,
  });
});

test('a side chat goes to the trash with the chat it was opened in', async () => {
  const headers = await signIn();

  const id = await create(headers);

  const entryId = (await entries(headers, id)).at(-1)!.id;

  const fork = await branch(headers, id, { entryId, kind: 'fork' });

  const side = await branch(headers, fork, {
    content: 'bar',
    entryId,
    kind: 'side',
  });

  const trash = async (chat: number) => {
    await call(headers, 'DELETE', `/conversations/${chat}`);

    return (await call(headers, 'GET', `/conversations/${side}`)).status;
  };

  expect([await trash(id), await trash(fork)]).toEqual([200, 404]);
});

test('side chats follow their chat into projects and the trash', async () => {
  const { headers, id, side } = await started();

  const project = (await call(headers, 'POST', '/projects', { name: 'foo' }))
    .body.project.id;

  await call(headers, 'PATCH', `/conversations/${id}`, { projectId: project });

  const trash = async () =>
    (await call(headers, 'GET', '/trash')).body.items.map(
      (item: Listed) => item.id
    );

  const status = async () =>
    (await call(headers, 'GET', `/conversations/${side}`)).status;

  expect([
    (await summary(headers, side)).projectId,
    await listedIn(headers, `?project=${project}`),
  ]).toEqual([project, [id]]);

  await call(headers, 'DELETE', `/conversations/${id}`);

  expect([await trash(), await status()]).toEqual([[id], 404]);

  await call(headers, 'POST', `/trash/conversation/${id}/restore`);

  expect([await trash(), await status()]).toEqual([[], 200]);

  await call(headers, 'DELETE', `/conversations/${side}`);

  expect(await trash()).toEqual([side]);

  await call(headers, 'POST', `/trash/conversation/${side}/restore`);
  await call(headers, 'DELETE', `/conversations/${id}`);

  expect([
    (await call(headers, 'DELETE', `/trash/conversation/${id}`)).body,
    await trash(),
    (await call(headers, 'POST', `/trash/conversation/${side}/restore`)).status,
  ]).toEqual([{ chats: [side, id] }, [], 404]);
});

test('a side chat moved into a project stays there when its chat goes to the trash', async () => {
  const { headers, id, side } = await started();

  const project = (await call(headers, 'POST', '/projects', { name: 'foo' }))
    .body.project.id;

  await call(headers, 'PATCH', `/conversations/${side}`, {
    projectId: project,
  });

  await call(headers, 'DELETE', `/conversations/${id}`);

  expect(await listedIn(headers, `?project=${project}`)).toEqual([side]);
});

test('a side chat that is shared or pinned stays when its chat goes to the trash', async () => {
  const [shared, pinned] = [await started(), await started()];

  const member = await person();

  await call(shared.headers, 'PUT', `/conversations/${shared.side}/people`, {
    people: [member.id],
  });

  await call(pinned.headers, 'PATCH', `/conversations/${pinned.side}`, {
    pinned: true,
  });

  for (const { headers, id } of [shared, pinned]) {
    await call(headers, 'DELETE', `/conversations/${id}`);
    await call(headers, 'DELETE', `/trash/conversation/${id}`);
  }

  expect([
    await listedIn(shared.headers),
    (await call(member.headers, 'GET', `/conversations/${shared.side}`)).status,
    await listedIn(pinned.headers),
  ]).toEqual([[shared.side], 200, [pinned.side]]);
});
