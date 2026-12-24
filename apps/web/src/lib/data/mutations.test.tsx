import { renderHookWithQuery } from '@/test/helpers';
import { useQuery } from '@tanstack/react-query';
import { expect, test } from 'vitest';

import { useRefreshMutation } from './mutations';

test('a slow load does not overwrite what was just saved', async () => {
  const load = Promise.withResolvers<string>();

  const { result } = await renderHookWithQuery(() => ({
    query: useQuery({ queryKey: ['foo'], queryFn: () => load.promise }),
    save: useRefreshMutation(async () => 'bar', { set: ['foo'] }),
  }));

  await result.current.save.mutateAsync();

  load.resolve('foo');

  await new Promise((resolve) => setTimeout(resolve, 50));

  expect(result.current.query.data).toBe('bar');
});
