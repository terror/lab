import { expect, test } from 'bun:test';

import { signIn } from '../../test/auth';
import { branch, call, create, entries, idle, forks } from '../../test/client';

test('a chat’s versions leave out its forks and keep to their own side of one', async () => {
  const headers = await signIn();

  const original = await create(headers);

  const reply = (await entries(headers, original)).at(-1)!;

  const forked = await branch(headers, original, {
    entryId: reply.id,
    kind: 'fork',
  });

  await call(headers, 'POST', `/conversations/${original}/messages`, {
    content: 'bar',
  });

  await idle(original);

  const message = (await entries(headers, original)).findLast(
    ({ kind }) => kind === 'lab.message'
  )!;

  const edited = await branch(headers, original, {
    content: 'baz',
    entryId: message.id,
    kind: 'edit',
  });

  const versions = [{ after: reply.id, chats: [original, edited] }];

  expect([
    await forks(headers, original),
    await forks(headers, edited),
    await forks(headers, forked),
  ]).toEqual([versions, versions, []]);
});

test('forks list every chat that branches where a chat does', async () => {
  const headers = await signIn();

  const first = await create(headers);

  const [, system, reply] = await entries(headers, first);

  const second = await branch(headers, first, {
    entryId: reply!.id,
    kind: 'retry',
  });

  const third = await branch(headers, second, {
    entryId: (await entries(headers, second)).at(-1)!.id,
    kind: 'retry',
  });

  const siblings = await forks(headers, third);

  await call(headers, 'POST', `/conversations/${second}/messages`, {
    content: 'bar',
  });

  await idle(second);

  const items = await entries(headers, second);

  const message = items.findLast(({ kind }) => kind === 'lab.message')!;

  const previous = items[items.indexOf(message) - 1]!;

  const fourth = await branch(headers, second, {
    content: 'baz',
    entryId: message.id,
    kind: 'edit',
  });

  const before = await forks(headers, fourth);

  await call(headers, 'DELETE', `/conversations/${first}`);

  expect({
    after: await forks(headers, fourth),
    before,
    siblings,
  }).toEqual({
    after: [
      { after: system!.id, chats: [fourth, third] },
      { after: previous.id, chats: [second, fourth] },
    ],
    before: [
      { after: system!.id, chats: [first, fourth, third] },
      { after: previous.id, chats: [second, fourth] },
    ],
    siblings: [{ after: system!.id, chats: [first, second, third] }],
  });
});
