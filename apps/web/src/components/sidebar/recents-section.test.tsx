import { Button } from '@/components/ui/button';
import { useNewTitle } from '@/lib/data/chat-title';
import type { ListedChat } from '@/lib/data/conversations';
import { listedChat, renderWithRouter, stubFetch } from '@/test/helpers';
import { useState } from 'react';
import { expect, test, vi } from 'vitest';

import { RecentsSection } from './recents-section';

vi.mock('@/lib/data/chat-title', { spy: true });

const chats = [1, 2, 3].map((id) => ({
  ...listedChat(id, `foo ${id}`),
  id: id as ListedChat['id'],
  owned: true,
  shared: false,
}));

function Recents() {
  const [selected, setSelected] = useState(1);

  return (
    <>
      <Button onClick={() => setSelected(2)}>bar</Button>
      <RecentsSection
        recents={{ items: chats, next: { status: 'none' }, status: 'ready' }}
        selected={selected}
      />
    </>
  );
}

test('switching chats leaves the other rows alone', async () => {
  stubFetch(() => new Promise<Response>(() => undefined));

  const { screen } = await renderWithRouter(() => <Recents />);

  await expect
    .element(screen.getByRole('link', { name: 'foo 3' }))
    .toBeVisible();

  vi.mocked(useNewTitle).mockClear();

  await screen.getByRole('button', { name: 'bar' }).click();

  await expect
    .element(screen.getByRole('link', { name: 'foo 2' }))
    .toHaveAttribute('aria-current', 'page');

  expect(new Set(vi.mocked(useNewTitle).mock.calls.map(([id]) => id))).toEqual(
    new Set([1, 2])
  );
});
