import { Plan } from '@/components/chat/plan';
import { Button } from '@/components/ui/button';
import { Toaster } from '@/components/ui/sonner';
import { useChatComposer } from '@/lib/chat/chat-composer';
import { ToolConversation } from '@/lib/chat/tool-history';
import {
  renderHookWithQuery,
  renderWithQuery,
  renderWithRouter,
  sent,
  stubFetch,
} from '@/test/helpers';
import { queryOptions, useMutation, useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { expect, test, vi } from 'vitest';

import { call, client } from './client';
import {
  useOneAtATime,
  useOptimisticMutation,
  useRefreshMutation,
} from './mutations';
import { createQueryClient } from './query-client';
import { useStartChat } from './start-chat';

test('a slow load does not overwrite what was just saved', async () => {
  const load = Promise.withResolvers<string>();

  const options = queryOptions({
    queryKey: ['foo'],
    queryFn: () => load.promise,
  });

  const { result } = await renderHookWithQuery(() => ({
    query: useQuery(options),
    save: useRefreshMutation(async () => 'bar', { set: options.queryKey }),
  }));

  await result.current.save.mutateAsync();

  load.resolve('foo');

  await new Promise((resolve) => setTimeout(resolve, 50));

  expect(result.current.query.data).toBe('bar');
});

test('a second press waits for the first, and can try again after it', async () => {
  const save = vi
    .fn<(value: string) => Promise<void>>()
    .mockRejectedValueOnce(new Error('foo'))
    .mockResolvedValue();

  const { result } = await renderHookWithQuery(() =>
    useOneAtATime(useRefreshMutation(save, {}))
  );

  result.current.mutate('bar');
  result.current.mutate('baz');

  await expect.poll(() => result.current.isError).toBe(true);

  result.current.mutate('qux');

  await expect.poll(() => result.current.isSuccess).toBe(true);

  expect(save.mock.calls.map(([value]) => value)).toEqual(['bar', 'qux']);
});

test('changes to the same list are saved in order', async () => {
  const first = Promise.withResolvers<string[]>();

  const save = vi
    .fn<(value: string) => Promise<string[]>>()
    .mockReturnValueOnce(first.promise)
    .mockResolvedValueOnce(['foo', 'bar']);

  const options = queryOptions({
    initialData: [],
    queryFn: () => Promise.resolve<string[]>([]),
    queryKey: ['foo'],
    staleTime: Infinity,
  });

  const queryClient = createQueryClient();

  const { result } = await renderHookWithQuery(
    () => [
      useRefreshMutation(save, { set: options.queryKey }),
      useRefreshMutation(save, { set: options.queryKey }),
    ],
    queryClient
  );

  const [foo, bar] = result.current;

  const saved = Promise.all([foo?.mutateAsync('foo'), bar?.mutateAsync('bar')]);

  await expect.poll(() => save.mock.calls.length).toBe(1);

  first.resolve(['foo']);

  await saved;

  expect(queryClient.getQueryData(options.queryKey)).toEqual(['foo', 'bar']);
});

test('a change that fails to save is taken back, unless another followed it', async () => {
  const options = queryOptions({
    queryFn: () => Promise.reject<string[]>(new Error('foo')),
    queryKey: ['foo'],
  });

  const queryClient = createQueryClient();

  queryClient.setQueryData(options.queryKey, []);

  const first = Promise.withResolvers<void>();
  const last = Promise.withResolvers<void>();

  const save = vi
    .fn<(value: string) => Promise<void>>()
    .mockReturnValueOnce(first.promise)
    .mockResolvedValueOnce()
    .mockReturnValueOnce(last.promise);

  const { result } = await renderHookWithQuery(
    () =>
      useOptimisticMutation({
        mutationFn: save,
        queryKey: options.queryKey,
        update: (current, value) => [...(current ?? []), value],
      }),
    queryClient
  );

  const shown = () => queryClient.getQueryData(options.queryKey);

  result.current.mutate('bar');
  result.current.mutate('baz');

  await expect.poll(() => queryClient.isMutating()).toBe(1);

  first.reject(new Error('foo'));

  await expect.poll(() => queryClient.isMutating()).toBe(0);

  expect(shown()).toEqual(['bar', 'baz']);

  result.current.mutate('qux');

  await expect.poll(shown).toEqual(['bar', 'baz', 'qux']);

  last.reject(new Error('foo'));

  await expect.poll(shown).toEqual(['bar', 'baz']);
});

function Save() {
  const { mutate } = useRefreshMutation(
    () => call(client.preferences.$patch({ json: {} })),
    { fields: { foo: [409] } }
  );

  return <Button onClick={() => mutate()}>foo</Button>;
}

function Send() {
  const { send } = useChatComposer(1);

  return (
    <Button
      onClick={() => send({ attachments: [], content: 'bar', quotes: [] })}
    >
      foo
    </Button>
  );
}

function Start() {
  const { mutate } = useStartChat();

  return (
    <Button
      onClick={() =>
        mutate({ attachments: [], content: 'bar', model: undefined })
      }
    >
      foo
    </Button>
  );
}

function Background() {
  const { mutate } = useMutation({
    meta: { background: true },
    mutationFn: () => call(client.preferences.$patch({ json: {} })),
  });

  return <Button onClick={() => mutate()}>foo</Button>;
}

async function fail(
  message: string,
  ui: ReactNode,
  role: 'button' | 'checkbox' = 'button'
) {
  const answer = Promise.withResolvers<Response>();
  const fetch = stubFetch(async () => (await answer.promise).clone());

  const { client: queryClient, screen } = await renderWithRouter(() => ui);

  await screen.getByRole(role, { name: 'foo' }).click();
  await expect.poll(() => sent(fetch, 'PATCH', 'POST', 'PUT').length).toBe(1);
  await screen.unmount();

  answer.resolve(Response.json({ error: message }, { status: 409 }));

  await expect.poll(() => queryClient.isMutating()).toBe(0);

  fetch.mockRestore();
}

test('a save or a send that fails says so once its page is gone', async () => {
  await fail('save', <Save />);
  await fail('send', <Send />);
  await fail('start', <Start />);
  await fail('background', <Background />);
  await fail(
    'plan',
    <ToolConversation value={1}>
      <Plan editable steps={[{ status: 'pending', text: 'foo' }]} />
    </ToolConversation>,
    'checkbox'
  );

  const { screen } = await renderWithQuery(<Toaster />);

  await expect
    .poll(() =>
      screen
        .getByRole('listitem')
        .elements()
        .map(({ textContent }) => textContent)
    )
    .toEqual(['plan', 'start', 'send', 'save']);
});
