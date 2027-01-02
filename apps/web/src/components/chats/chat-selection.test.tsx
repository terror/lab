import { ConversationItem } from '@/components/chats/conversation-item';
import { Toaster } from '@/components/ui/sonner';
import { listedChat, renderWithRouter, sent, stubFetch } from '@/test/helpers';
import { expect, test } from 'vitest';
import { userEvent } from 'vitest/browser';

import { ChatSelection } from './chat-selection';

const chats = ['foo', 'bar', 'baz', 'qux'].map((title, index) => ({
  ...listedChat(index + 1, title),
  owned: title !== 'qux',
  projectId: title === 'baz' ? 7 : null,
  shared: title === 'qux',
}));

async function renderChats(handler: Parameters<typeof stubFetch>[0]) {
  const fetch = stubFetch((url, init) =>
    url.pathname === '/api/projects'
      ? Response.json({
          projects: [7, 8].map((id) => ({
            chats: 1,
            id,
            instructions: '',
            name: `project ${id}`,
          })),
        })
      : handler(url, init)
  );

  const { screen } = await renderWithRouter(() => (
    <>
      <ChatSelection footer={<p>footer</p>}>
        <ul>
          {chats.map((chat) => (
            <ConversationItem
              key={chat.id}
              conversation={chat}
              selected={false}
            />
          ))}
        </ul>
      </ChatSelection>
      <Toaster />
    </>
  ));

  await screen.getByRole('link', { name: 'foo' }).click({ button: 'right' });
  await screen.getByRole('menuitem', { name: 'Select chats' }).click();

  return { fetch, screen };
}

test('several chats can be picked, moved to the trash and put back', async () => {
  const { fetch, screen } = await renderChats(() => Response.json({}));

  const first = screen.getByRole('checkbox', { name: 'foo' });

  await expect.element(first).toBeChecked();
  await expect.element(first).toHaveFocus();
  await expect.element(screen.getByRole('link', { name: 'qux' })).toBeVisible();

  await screen
    .getByRole('checkbox', { name: 'baz' })
    .click({ modifiers: ['Shift'] });
  await screen.getByRole('checkbox', { name: 'bar' }).click();

  await expect.element(screen.getByText('2 selected')).toBeVisible();

  await screen.getByRole('button', { name: 'Delete' }).click();

  await expect
    .element(screen.getByText('2 chats moved to Trash.'))
    .toBeVisible();
  await expect.element(screen.getByText('footer')).toBeVisible();

  await screen.getByRole('button', { name: 'Undo' }).click();

  await expect
    .poll(() => sent(fetch, 'DELETE', 'POST').map(([, path]) => path))
    .toEqual([
      '/api/conversations/1',
      '/api/conversations/3',
      '/api/trash/conversation/1/restore',
      '/api/trash/conversation/3/restore',
    ]);
});

test('chats that could not move stay selected, and the others can go back', async () => {
  const { fetch, screen } = await renderChats(({ pathname }) =>
    pathname === '/api/conversations/2'
      ? new Response(null, { status: 500 })
      : Response.json({})
  );

  await screen.getByRole('checkbox', { name: 'bar' }).click();
  await screen.getByRole('checkbox', { name: 'baz' }).click();
  await screen.getByRole('button', { name: 'Move to project' }).click();
  await screen.getByRole('menuitem', { name: 'project 8' }).click();

  await expect
    .element(screen.getByText('Couldn’t move 1 chat. Try again.'))
    .toBeVisible();
  await expect.element(screen.getByText('1 selected')).toBeVisible();
  await expect
    .element(screen.getByRole('checkbox', { name: 'bar' }))
    .toBeChecked();

  await screen.getByRole('button', { name: 'Undo' }).click();

  await expect
    .poll(() => sent(fetch, 'PATCH').slice(3))
    .toEqual([
      ['PATCH', '/api/conversations/1', '{"projectId":null}'],
      ['PATCH', '/api/conversations/3', '{"projectId":7}'],
    ]);

  await userEvent.keyboard('{Escape}');

  await expect.element(screen.getByText('footer')).toBeVisible();
  await expect.element(screen.getByRole('link', { name: 'baz' })).toHaveFocus();
});
