import { ToolConversation } from '@/lib/chat/tool-history';
import { renderWithQuery } from '@/test/helpers';
import { expect, test, vi } from 'vitest';

import { ToolCards } from './tool-steps';

test('a card that can’t be drawn leaves the ones beside it alone', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined);

  const props = { progress: undefined, result: undefined, working: false };

  const { screen } = await renderWithQuery(
    <>
      <ToolCards
        call={{
          get arguments(): never {
            throw new Error('foo');
          },
          id: 'foo',
          name: 'delegate',
          type: 'toolCall',
        }}
        {...props}
      />
      <ToolCards
        call={{
          arguments: { tasks: [{ title: 'bar' }] },
          id: 'bar',
          name: 'delegate',
          type: 'toolCall',
        }}
        {...props}
      />
    </>
  );

  await expect
    .element(screen.getByRole('alert'))
    .toHaveTextContent('Couldn’t show this.');
  await expect
    .element(screen.getByRole('listitem'))
    .toHaveTextContent('barStopped');
});

test('a script shows one card for each tool it asks to use', async () => {
  const { screen } = await renderWithQuery(
    <ToolConversation value={7}>
      <ToolCards
        call={{ arguments: {}, id: 'foo', name: 'codemode', type: 'toolCall' }}
        progress={{
          details: {
            approvals: ['bar', 'baz', 'bar'].map((action, index) => ({
              action,
              callId: `foo/c${index}`,
              summary: [],
            })),
          },
          status: 'waiting',
        }}
        result={undefined}
        working
      />
    </ToolConversation>
  );

  await expect
    .element(screen.getByRole('group', { name: 'bar 2 times' }))
    .toBeVisible();
  await expect
    .element(screen.getByRole('group', { name: 'baz' }))
    .toBeVisible();
});
