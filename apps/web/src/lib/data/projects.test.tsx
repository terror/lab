import { Toaster } from '@/components/ui/sonner';
import { renderHookWithQuery, sent, stubFetch } from '@/test/helpers';
import { expect, test } from 'vitest';
import { render } from 'vitest-browser-react';

import { useMoveApp } from './app-pins';
import { useMoveChat } from './chat-changes';

test('a move to a project that isn’t listed still says it moved', async () => {
  stubFetch(() => new Response(null, { status: 204 }));

  const toasts = await render(<Toaster />);

  const { result } = await renderHookWithQuery(() => ({
    app: useMoveApp(1, 'foo'),
    chat: useMoveChat(1, () => undefined),
  }));

  await result.current.app.mutateAsync({ from: null, to: 7 });
  await result.current.chat.mutateAsync({ from: null, to: 7 });

  await expect
    .poll(() =>
      toasts
        .getByRole('listitem')
        .elements()
        .map(({ textContent }) => textContent)
    )
    .toEqual(['Moved to project.Undo', 'Moved to project.Undo']);
});

test('a chat or an app moved twice ends up where it was moved last', async () => {
  const first = Promise.withResolvers<void>();

  const fetch = stubFetch(async () => {
    await first.promise;

    return new Response(null, { status: 204 });
  });

  const { result } = await renderHookWithQuery(() => ({
    app: useMoveApp(1, 'foo'),
    chat: useMoveChat(1, () => undefined),
  }));

  const moves = () => sent(fetch, 'PATCH', 'PUT').map(([, , body]) => body);

  for (const move of [result.current.app, result.current.chat]) {
    move.mutate({ from: null, to: 7 });
    move.mutate({ from: 7, to: 8 });
  }

  await new Promise((resolve) => setTimeout(resolve, 50));

  const before = moves();

  first.resolve();

  await expect.poll(() => moves().length).toBe(4);

  expect([before, moves().slice(2)]).toEqual([
    ['{"projectId":7}', '{"projectId":7}'],
    ['{"projectId":8}', '{"projectId":8}'],
  ]);
});
