import { toolRenderer } from '@/components/tools';
import { renderWithRouter } from '@/test/helpers';
import { expect, test } from 'vitest';

test('a settings change shows the names Settings uses', async () => {
  const { screen } = await renderWithRouter(() => (
    <>
      {toolRenderer('preferences_update').preview?.({
        active: false,
        args: {},
        callId: 'foo',
        details: {
          change: { chatSort: 'created', font: 'Foo', theme: 'dark' },
        },
        history: [],
        output: '',
      })}
    </>
  ));

  await expect.element(screen.getByRole('list')).toBeVisible();

  expect(
    screen
      .getByRole('listitem')
      .elements()
      .map((item) => item.textContent)
  ).toEqual(['Sort chats byDate created', 'FontFoo', 'ThemeDark']);
});
