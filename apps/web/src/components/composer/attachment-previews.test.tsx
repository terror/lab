import { composer, files, paste } from '@/test/composer';
import { renderWithQuery, stubFetch } from '@/test/helpers';
import { expect, test, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { userEvent } from 'vitest/browser';

import { AttachmentPreviews } from './attachment-previews';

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

test('a file shows how far it has been read', async () => {
  const screen = await render(
    <AttachmentPreviews
      attachments={[]}
      onAttachmentsChange={() => undefined}
      reading={[
        { id: 1, name: 'foo' },
        { id: 2, name: 'bar', progress: { done: 8, total: 9 } },
        { id: 3, name: 'baz', progress: { done: 9, total: 9 } },
      ]}
    />
  );

  expect(
    screen
      .getByRole('progressbar')
      .elements()
      .map((flask) => [
        flask.getAttribute('aria-label'),
        flask.getAttribute('aria-valuetext'),
      ])
  ).toEqual([
    ['Reading foo', 'Reading…'],
    ['Reading bar', 'Page 8 of 9'],
    ['Reading baz', 'Finishing…'],
  ]);
});

test('a file being read is shown until it is attached', async () => {
  stubFetch(() => Response.json({ default: null, models: [] }));

  const text = Promise.withResolvers<string>();

  vi.spyOn(File.prototype, 'text').mockReturnValue(text.promise);

  const { screen } = await renderWithQuery(composer());

  paste(screen.getByLabelText('Message').element(), [new File(['foo'], 'bar')]);

  const flask = screen.getByRole('progressbar', { name: 'Reading bar' });

  await expect.element(flask).toBeVisible();

  text.resolve('foo');

  await expect.element(flask).not.toBeInTheDocument();
});
