import { schema } from '@lab/db';
import { expect, test } from 'bun:test';
import { eq } from 'drizzle-orm';

import { signIn } from '../../test/auth';
import {
  call,
  chat,
  create,
  idle,
  listed,
  pretendRunning,
  settle,
} from '../../test/client';
import { db } from '../core/db';

test('conversations are listed by their latest message', async () => {
  const headers = await signIn();

  const first = await create(headers);
  const second = await create(headers);

  await call(headers, 'POST', `/conversations/${first}/messages`, {
    content: 'bar',
  });

  await idle(first);

  expect(await call(headers, 'GET', '/conversations')).toEqual({
    body: {
      conversations: [listed(first), listed(second)],
      next: null,
    },
    status: 200,
  });
});

test('conversations are listed in pages', async () => {
  const headers = await signIn();

  const first = await create(headers);
  const second = await create(headers);

  const page = await call(headers, 'GET', '/conversations?limit=1');

  expect(page).toEqual({
    body: {
      conversations: [listed(second)],
      next: expect.any(String),
    },
    status: 200,
  });

  expect(
    await call(
      headers,
      'GET',
      `/conversations?limit=1&cursor=${page.body.next}`
    )
  ).toEqual({
    body: {
      conversations: [listed(first)],
      next: null,
    },
    status: 200,
  });
});

test('conversations can be listed by creation', async () => {
  const headers = await signIn();

  const first = await create(headers);
  const second = await create(headers);

  await call(headers, 'POST', `/conversations/${first}/messages`, {
    content: 'bar',
  });

  await idle(first);

  const page = await call(
    headers,
    'GET',
    '/conversations?sort=created&limit=1'
  );

  expect(page).toEqual({
    body: {
      conversations: [listed(second)],
      next: expect.any(String),
    },
    status: 200,
  });

  expect(
    await call(
      headers,
      'GET',
      `/conversations?sort=created&limit=1&cursor=${page.body.next}`
    )
  ).toEqual({
    body: {
      conversations: [listed(first)],
      next: null,
    },
    status: 200,
  });
});

test('conversations can be listed by title', async () => {
  const headers = await signIn();

  const first = await create(headers);
  const second = await create(headers);
  const third = await create(headers);

  await call(headers, 'PATCH', `/conversations/${first}`, { title: 'bar' });
  await call(headers, 'PATCH', `/conversations/${second}`, { title: 'Qux' });

  await settle();

  await db
    .update(schema.conversation)
    .set({ title: null })
    .where(eq(schema.conversation.id, third));

  const page = await call(headers, 'GET', '/conversations?sort=title&limit=2');

  expect(page).toEqual({
    body: {
      conversations: [
        listed(first, { title: 'bar' }),
        listed(second, { title: 'Qux' }),
      ],
      next: expect.any(String),
    },
    status: 200,
  });

  expect(
    await call(
      headers,
      'GET',
      `/conversations?sort=title&limit=2&cursor=${page.body.next}`
    )
  ).toEqual({
    body: {
      conversations: [listed(third, { title: null })],
      next: null,
    },
    status: 200,
  });
});

test('running chats are listed for their owner and the people in them', async () => {
  const [owner, member, outsider] = [
    await signIn(),
    await signIn(),
    await signIn(),
  ];

  const { body } = await call(member, 'GET', '/auth/get-session');

  const id = await chat(owner, { content: 'foo', people: [body.user.id] });

  const active = async (headers: Headers) => {
    await pretendRunning(id);

    return (await call(headers, 'GET', '/conversations/active')).body.chats;
  };

  const running = [{ id, title: 'foo', waiting: false }];

  expect({
    idle: (await call(owner, 'GET', '/conversations/active')).body.chats,
    member: await active(member),
    outsider: await active(outsider),
    owner: await active(owner),
  }).toEqual({ idle: [], member: running, outsider: [], owner: running });
});

test('running conversations are marked in the list', async () => {
  const headers = await signIn();

  const id = await create(headers);

  await pretendRunning(id);

  expect(await call(headers, 'GET', '/conversations')).toEqual({
    body: {
      conversations: [
        listed(id, { activity: 'running', running: true, unread: false }),
      ],
      next: null,
    },
    status: 200,
  });
});
