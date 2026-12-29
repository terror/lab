import { ChatHeader } from '@/components/chat/chat-header';
import { Toaster } from '@/components/ui/sonner';
import { renderWithRouter, stubFetch } from '@/test/helpers';
import { expect, test, vi } from 'vitest';

const steps = [
  {
    agent: null,
    at: '1970-01-01T00:00:00.000Z',
    facts: [],
    failed: false,
    id: 1,
    text: 'foo',
    title: 'User',
  },
  {
    agent: 'bar',
    at: null,
    facts: ['baz', 'error'],
    failed: true,
    id: 2,
    text: 'qux',
    title: 'Assistant',
  },
];

async function openMenu(developerMode: boolean, owned = true) {
  stubFetch(({ pathname }) => {
    switch (pathname) {
      case '/api/conversations/1':
        return Response.json({
          forks: [],
          id: 1,
          owned,
          pinned: false,
          projectId: null,
          running: false,
          shared: null,
          title: 'foo',
        });
      case '/api/conversations/1/trace':
        return Response.json({ steps });
      case '/api/preferences':
        return Response.json({ preferences: { developerMode } });
      default:
        return Response.json({ projects: [] });
    }
  });

  const { client, screen } = await renderWithRouter(
    () => (
      <>
        <ChatHeader id={1} />
        <Toaster />
      </>
    ),
    { path: '/c/1' }
  );

  await expect.poll(() => client.isFetching()).toBe(0);

  await screen.getByRole('button', { name: 'Options for foo' }).click();

  await expect
    .element(screen.getByRole('menuitem', { name: 'Rename' }))
    .toBeVisible();

  return screen;
}

async function offered(developerMode: boolean, owned?: boolean) {
  const screen = await openMenu(developerMode, owned);

  const shown =
    screen.getByRole('menuitem', { name: 'View trace' }).query() !== null;

  await screen.unmount();

  return shown;
}

test('developer mode adds a trace to the menu of your own chats', async () => {
  expect([
    await offered(true),
    await offered(true, false),
    await offered(false),
  ]).toEqual([true, false, false]);
});

test('a trace shows each step and copies them all', async () => {
  const copied = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();

  const screen = await openMenu(true);

  await screen.getByRole('menuitem', { name: 'View trace' }).click();
  await screen
    .getByRole('button', { exact: false, name: 'bar · Assistant' })
    .click();

  await expect.element(screen.getByText('qux')).toBeVisible();

  await screen.getByRole('button', { name: 'Copy trace' }).click();

  await expect.element(screen.getByText('Trace copied.')).toBeVisible();

  expect(copied.mock.calls).toEqual([
    [
      'Trace of chat 1\n\n=== User ===\nentry 1 · 1970-01-01T00:00:00.000Z\n\nfoo\n\n=== bar · Assistant ===\nentry 2 · baz · error\n\nqux',
    ],
  ]);
});
