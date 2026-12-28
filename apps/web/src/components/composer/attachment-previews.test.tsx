import { composer, files } from '@/test/composer';
import { renderWithQuery, stubFetch } from '@/test/helpers';
import { expect, test } from 'vitest';
import { userEvent } from 'vitest/browser';

test('focus moves to the message box when a file is removed', async () => {
  stubFetch(() => Response.json({ default: null, models: [] }));

  const { screen } = await renderWithQuery(
    composer({ attachments: files.slice(0, 1) })
  );

  screen.getByRole('button', { name: 'Remove foo' }).element().focus();

  await userEvent.keyboard('{Enter}');

  expect(document.activeElement).toBe(
    screen.getByLabelText('Message').element()
  );
});
