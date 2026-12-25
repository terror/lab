import { Toaster } from '@/components/ui/sonner';
import { renderHookWithQuery, renderWithQuery } from '@/test/helpers';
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

test('a failed save says so once its form is gone', async () => {
  const { screen } = await renderWithQuery(<Toaster />);
  const saved = Promise.withResolvers<string>();

  const { result, unmount } = await renderHookWithQuery(() =>
    useRefreshMutation(() => saved.promise, { inlineError: true })
  );

  result.current.mutate();

  await unmount();

  saved.reject(new Error('foo'));

  await expect.element(screen.getByText('foo')).toBeVisible();
});
