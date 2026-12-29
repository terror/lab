import { expect, test } from 'bun:test';

import { signIn } from '../../test/auth';
import { branch, call, create, entries, idle } from '../../test/client';

test('a fork, its versions and its first message edited name the chat they came from', async () => {
  const headers = await signIn();

  const id = await create(headers);

  const reply = (await entries(headers, id)).at(-1)!;

  const origin = async (chat: number) =>
    (await call(headers, 'GET', `/conversations/${chat}`)).body.origin;

  const forked = await branch(headers, id, { kind: 'fork' });

  await call(headers, 'POST', `/conversations/${forked}/messages`, {
    content: 'bar',
  });

  await idle(forked);

  const items = await entries(headers, forked);

  const retried = await branch(headers, forked, {
    entryId: items.at(-1)!.id,
    kind: 'retry',
  });

  const edited = await branch(headers, forked, {
    content: 'baz',
    entryId: items.findLast(({ kind }) => kind === 'lab.message')!.id,
    kind: 'edit',
  });

  const origins = await Promise.all([id, forked, retried, edited].map(origin));

  await call(headers, 'DELETE', `/conversations/${id}`);

  const from = { after: reply.id, chat: { id, title: 'foo' }, kind: 'fork' };

  expect([...origins, await origin(forked)]).toEqual([
    null,
    from,
    from,
    from,
    { ...from, chat: null },
  ]);
});
