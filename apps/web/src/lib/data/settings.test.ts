import { stubFetch } from '@/test/helpers';
import { QueryClient } from '@tanstack/react-query';
import { expect, test } from 'vitest';

import { openSettings } from './settings';

test('opening settings loads who is an admin first', async () => {
  stubFetch(({ pathname }) =>
    Response.json(pathname === '/api/profile' ? { admin: true } : {})
  );

  const client = new QueryClient();

  await openSettings(client, 'workspace');

  expect(client.getQueryData(['profile'])).toEqual({ admin: true });
});

test('opening usage loads the past year first', async () => {
  stubFetch(() => Response.json({}));

  const client = new QueryClient();

  await openSettings(client, 'usage');

  expect(client.getQueryData(['usage', 365])).toEqual({});
});
