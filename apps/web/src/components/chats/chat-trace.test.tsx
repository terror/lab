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
  model(4, [], { error: 'qux', stopReason: 'error' }, { failed: true }),
  step(5, { kind: 'message' }, { text: 'bob' }),
  model(6, [], { text: 'reply' }),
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
        return Response.json({ ending: null, running: false, steps });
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

test('a trace tells the story, then opens the step that failed', async () => {
  const copied = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();

  const screen = await openTrace(1280);

  await expect
    .element(
      screen.getByRole('heading', {
        name: 'Couldn’t get an answer from the model',
      })
    )
    .toBeVisible();

  const failure = screen.getByRole('button', { name: /broken$/ });

  await failure.click();

  await expect
    .element(screen.getByRole('heading', { name: 'Couldn’t run foo' }))
    .toBeVisible();

  await expect.element(failure).not.toBeInTheDocument();

  await screen.getByRole('button', { name: 'Copy' }).click();

  await expect.element(screen.getByText('Step copied.')).toBeVisible();

  await screen.getByRole('button', { name: 'Back' }).click();

  await expect.element(failure).toHaveFocus();

  await screen.getByRole('button', { name: 'All 2 steps' }).click();

  await screen.getByRole('textbox', { name: 'Find a step' }).fill('nothing');

  await expect
    .element(screen.getByText('No step mentions that.'))
    .toBeVisible();

  await screen.getByRole('button', { name: 'Copy' }).click();

  await expect.element(screen.getByText('Trace copied.')).toBeVisible();

  expect(copied).toHaveBeenCalledTimes(2);
});

test('another request is picked from the top of the trace', async () => {
  const screen = await openTrace(390);

  await screen.getByRole('button', { name: 'foo', exact: true }).click();

  await screen.getByRole('menuitemradio', { name: /^bob/ }).click();

  await expect
    .element(screen.getByRole('heading', { name: 'Replied in 2s' }))
    .toBeVisible();
});
