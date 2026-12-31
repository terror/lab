import type { Attachment } from '@/lib/data/attachments';
import '@/index.css';
import { composer, files, paste } from '@/test/composer';
import { emulateTouch, renderWithQuery, stubFetch } from '@/test/helpers';
import { useState } from 'react';
import { expect, test, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { page, userEvent } from 'vitest/browser';

import { AttachmentPreviews } from './attachment-previews';

function Attaching() {
  const [attachments, setAttachments] = useState<Attachment[]>([]);

  return composer({ attachments, onAttachmentsChange: setAttachments });
}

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

test('attached files stay in one row on a phone', async () => {
  await page.viewport(390, 800);
  await emulateTouch();

  stubFetch(() => Response.json({ default: null, models: [] }));

  const { screen } = await renderWithQuery(
    composer({
      attachments: Array.from({ length: 8 }, () => files.slice(0, 1)).flat(),
    })
  );

  const tops = screen
    .getByRole('button', { name: 'Remove foo' })
    .elements()
    .map((button) => button.getBoundingClientRect().top);

  expect([tops.length, new Set(tops).size]).toEqual([8, 1]);
});

test('a file shows how far it has been read', async () => {
  const screen = await render(
    <AttachmentPreviews
      attachments={[]}
      onAttachmentsChange={() => undefined}
      reading={[
        { id: 1, kind: 'reading', name: 'foo' },
        {
          id: 2,
          kind: 'reading',
          name: 'bar',
          progress: { done: 8, total: 9 },
        },
        {
          id: 3,
          kind: 'reading',
          name: 'baz',
          progress: { done: 9, total: 9 },
        },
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

  const bytes = Promise.withResolvers<ArrayBuffer>();

  vi.spyOn(File.prototype, 'arrayBuffer').mockReturnValue(bytes.promise);

  const { screen } = await renderWithQuery(composer());

  paste(screen.getByLabelText('Message').element(), [new File(['foo'], 'bar')]);

  const flask = screen.getByRole('progressbar', { name: 'Reading bar' });

  await expect.element(flask).toBeVisible();

  bytes.resolve(new ArrayBuffer());

  await expect.element(flask).not.toBeInTheDocument();
});

test('an attached file can be sent while its flask fills', async () => {
  stubFetch(() => Response.json({ default: null, models: [] }));

  const { screen } = await renderWithQuery(<Attaching />);

  paste(screen.getByLabelText('Message').element(), [new File(['foo'], 'bar')]);

  await expect
    .element(screen.getByRole('button', { name: 'Send' }))
    .toBeEnabled();

  const flask = screen.getByRole('progressbar', { name: 'Reading bar' });
  const remove = screen.getByRole('button', { name: 'Remove bar' });

  expect([
    flask.element().getAttribute('aria-valuetext'),
    remove.elements().length,
  ]).toEqual(['Ready', 0]);

  await expect.element(remove, { timeout: 3000 }).toBeVisible();

  expect(flask.elements()).toEqual([]);
});
