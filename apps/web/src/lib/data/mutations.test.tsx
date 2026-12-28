import { Plan } from '@/components/chat/plan';
import { ToolConversation } from '@/components/tools';
import { Button } from '@/components/ui/button';
import { Toaster } from '@/components/ui/sonner';
import { useChatComposer } from '@/lib/chat/chat-composer';
import {
  renderHookWithQuery,
  renderWithQuery,
  renderWithRouter,
  sent,
  stubFetch,
} from '@/test/helpers';
import { queryOptions, useMutation, useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { expect, test } from 'vitest';

import { call, client } from './client';
import { useRefreshMutation } from './mutations';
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

function Save() {
  const { mutate } = useRefreshMutation(
    () => call(client.preferences.$patch({ json: {} })),
    { fieldStatuses: [409] }
  );

  return <Button onClick={() => mutate()}>foo</Button>;
}

function Send() {
  const { send } = useChatComposer(1);

  return (
    <Button
      onClick={() =>
        send({ attachments: [], content: 'bar', quotes: [], steer: false })
      }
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
  const fetch = stubFetch(() => answer.promise);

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
