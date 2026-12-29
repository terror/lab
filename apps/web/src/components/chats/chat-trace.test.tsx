import { ChatHeader } from '@/components/chat/chat-header';
import { Toaster } from '@/components/ui/sonner';
import { renderWithRouter, stubFetch } from '@/test/helpers';
import { message, model, step, tool } from '@/test/trace';
import { expect, test, vi } from 'vitest';
import { page } from 'vitest/browser';

const steps = [
  message(1),
  model(2, ['foo'], { thinking: 'qux' }),
  tool(3, 'foo', { failed: true, text: 'broken' }),
  model(4, [], { text: 'reply' }),
  step(5, { kind: 'message' }, { text: 'bob' }),
  model(6),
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

async function openTrace(width: number) {
  await page.viewport(width, 800);

  const screen = await openMenu(true);

  await screen.getByRole('menuitem', { name: 'View trace' }).click();

  return screen;
}

test('a trace opens on its failure beside the steps', async () => {
  const copied = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();

  const screen = await openTrace(1280);

  await expect
    .element(screen.getByRole('heading', { name: 'What went wrong' }))
    .toBeVisible();

  await expect
    .element(screen.getByText('2 turns · 6 steps · 5.0s · $3.00'))
    .toBeVisible();

  await screen.getByRole('button', { name: 'Next step' }).click();

  await expect
    .element(screen.getByRole('heading', { name: 'Replied' }).first())
    .toBeVisible();

  await screen.getByRole('button', { name: 'Copy trace' }).click();

  await expect.element(screen.getByText('Trace copied.')).toBeVisible();

  expect(copied).toHaveBeenCalledOnce();

  await screen
    .getByRole('textbox', { name: 'Find in this trace' })
    .fill('nothing');

  await expect
    .element(screen.getByText('No step mentions that.'))
    .toBeVisible();
});

test('on a narrow screen a step opens as its own page', async () => {
  const screen = await openTrace(390);

  const failure = screen.getByRole('button', { name: /Carried on/ });

  await failure.click();

  await expect
    .element(screen.getByRole('heading', { name: 'What went wrong' }))
    .toBeVisible();

  await expect.element(failure).not.toBeInTheDocument();

  await screen.getByRole('button', { name: 'Back to all steps' }).click();

  await expect.element(failure).toBeVisible();
});
