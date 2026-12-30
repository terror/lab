import { Toaster } from '@/components/ui/sonner';
import { renderHookWithQuery, stubFetch } from '@/test/helpers';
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
