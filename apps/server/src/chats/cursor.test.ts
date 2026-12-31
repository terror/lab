import { expect, test } from 'bun:test';

import { signIn } from '../../test/auth';
import { call, create, listed } from '../../test/client';

function cursor(values: string[]) {
  return Buffer.from(JSON.stringify([values, 1])).toString('base64url');
}

test('tampered cursors are rejected', async () => {
  const headers = await signIn();

  const statuses = await Promise.all(
    [
      `/conversations?cursor=${cursor(['foo'])}`,
      `/conversations?sort=title&cursor=${cursor(['foo', 'bar'])}`,
      `/conversations?sort=title&cursor=${cursor(['true', '\0'])}`,
      '/library?cursor=foo',
      '/library?cursor=253402300800000.1.0',
    ].map((path) => call(headers, 'GET', path))
  );

  expect(statuses).toEqual(
    Array.from({ length: 5 }, () => ({
      body: { error: 'Invalid cursor' },
      status: 400,
    }))
  );
});

test('paging continues after the cursor chat is deleted', async () => {
  const headers = await signIn();

  const first = await create(headers);
  const second = await create(headers);

  const page = await call(headers, 'GET', '/conversations?limit=1');

  await call(headers, 'DELETE', `/conversations/${second}`);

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
