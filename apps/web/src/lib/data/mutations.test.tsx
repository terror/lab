import { Plan } from '@/components/chat/plan';
import { ToolConversation } from '@/components/tools';
import { Button } from '@/components/ui/button';
import { useChatComposer } from '@/lib/chat/chat-composer';
import {
  renderHookWithQuery,
  renderWithRouter,
  sent,
  stubFetch,
} from '@/test/helpers';
import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { toast } from 'sonner';
import { expect, test, vi } from 'vitest';

import { call, client } from './client';
import { useStartChat } from './conversations';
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

function Save() {
  const { mutate } = useRefreshMutation(
    () => call(client.preferences.$patch({ json: {} })),
    { inlineError: true }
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

async function fail(ui: ReactNode, role: 'button' | 'checkbox' = 'button') {
  const answer = Promise.withResolvers<Response>();
  const fetch = stubFetch(() => answer.promise);

  const { client: queryClient, screen } = await renderWithRouter(() => ui);

  await screen.getByRole(role, { name: 'foo' }).click();
  await expect.poll(() => sent(fetch, 'PATCH', 'POST', 'PUT').length).toBe(1);
  await screen.unmount();

  answer.resolve(Response.json({ error: 'baz' }, { status: 500 }));

  await expect.poll(() => queryClient.isMutating()).toBe(0);

  fetch.mockRestore();
}

test('a save or a send that fails says so once its page is gone', async () => {
  const error = vi.spyOn(toast, 'error');

  await fail(<Save />);
  await fail(<Send />);
  await fail(<Start />);
  await fail(
    <ToolConversation value={1}>
      <Plan editable steps={[{ status: 'pending', text: 'foo' }]} />
    </ToolConversation>,
    'checkbox'
  );

  expect(error.mock.calls).toEqual([['baz'], ['baz'], ['baz'], ['baz']]);
});
