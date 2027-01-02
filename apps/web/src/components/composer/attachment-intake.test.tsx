import { StartComposer } from '@/components/composer/start-composer';
import { Toaster } from '@/components/ui/sonner';
import type { Attachment } from '@/lib/data/attachments';
import { usePath } from '@/lib/location';
import { composer, files, paste } from '@/test/composer';
import { scannedPdf } from '@/test/files';
import { renderWithQuery, renderWithRouter, stubFetch } from '@/test/helpers';
import { useState } from 'react';
import { expect, test, vi } from 'vitest';
import { userEvent } from 'vitest/browser';

test('pasted files fill the attachment slots that are left', async () => {
  stubFetch(() => Response.json({ default: null, models: [] }));

  const onAttachmentsChange = vi.fn();

  const { screen } = await renderWithQuery(
    <>
      {composer({ attachments: files, onAttachmentsChange })}
      <Toaster />
    </>
  );

  paste(screen.getByLabelText('Message').element(), [
    new File(['bar'], 'bar'),
    new File(['baz'], 'baz'),
  ]);

  await expect
    .element(screen.getByText('You can attach up to 8 files.'))
    .toBeVisible();

  expect(onAttachmentsChange.mock.calls.map(([update]) => update([]))).toEqual([
    [{ name: 'bar', text: 'bar', type: 'file' }],
  ]);
});

test('pasted text is kept and its picture can be attached', async () => {
  stubFetch(() => Response.json({ default: null, models: [] }));

  const onAttachmentsChange = vi.fn();

  const { screen } = await renderWithQuery(
    <>
      {composer({ onAttachmentsChange })}
      <Toaster />
    </>
  );

  const canvas = new OffscreenCanvas(1, 1);

  canvas.getContext('2d');

  const image = await canvas.convertToBlob();

  const message = screen.getByLabelText('Message').element();
  const picture = new File([image], 'foo.png', { type: 'image/png' });

  expect([
    paste(message, [picture], 'foo.png'),
    paste(message, [picture], 'bar'),
  ]).toEqual([false, true]);

  await expect.poll(() => onAttachmentsChange.mock.calls.length).toBe(1);

  await screen.getByRole('button', { name: 'Attach image' }).click();

  await expect.poll(() => onAttachmentsChange.mock.calls.length).toBe(2);
});

test('a scan with more pages than there is room for is left out', async () => {
  stubFetch(() => Response.json({ default: null, models: [] }));

  const onAttachmentsChange = vi.fn();
  const toBlob = vi.spyOn(HTMLCanvasElement.prototype, 'toBlob');

  const { screen } = await renderWithQuery(
    <>
      {composer({ attachments: files, onAttachmentsChange })}
      <Toaster />
    </>
  );

  paste(screen.getByLabelText('Message').element(), [
    new File([scannedPdf(2)], 'bar.pdf'),
  ]);

  await expect
    .element(
      screen.getByText(
        'Couldn’t attach bar.pdf because each of its 2 scanned pages counts as a file, and you can attach up to 8 files. Try fewer pages.'
      )
    )
    .toBeVisible();

  expect(
    onAttachmentsChange.mock.calls.map(([update]) => update(files))
  ).toEqual([files]);

  expect(toBlob).not.toHaveBeenCalled();
});

test('a file still being read is there when you come back', async () => {
  stubFetch(() => Response.json({ default: null, models: [] }));

  const { router, screen } = await renderWithRouter(
    () => usePath() === '/foo' && <StartComposer draft='new' />,
    { path: '/foo' }
  );

  const file = new File(['bar'], 'bar');
  const content = Promise.withResolvers<ArrayBuffer>();

  vi.spyOn(file, 'arrayBuffer').mockReturnValue(content.promise);

  const reading = screen.getByLabelText('Reading bar');

  paste(screen.getByLabelText('Message').element(), [file]);

  await expect.element(reading).toBeVisible();

  router.history.push('/baz');

  await expect.element(reading).not.toBeInTheDocument();

  router.history.back();

  await expect.element(reading).toBeVisible();

  content.resolve(new TextEncoder().encode('bar').buffer);

  await expect
    .element(screen.getByRole('button', { name: 'Remove bar' }))
    .toBeVisible();
});

function Writing() {
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [draft, setDraft] = useState('foo ');

  return (
    <>
      {composer({
        attachments,
        draft,
        onAttachmentsChange: setAttachments,
        onDraftChange: setDraft,
      })}
      <Toaster />
    </>
  );
}

test('a long paste becomes a file, or text again if you keep it', async () => {
  stubFetch(() => Response.json({ default: null, models: [] }));

  const { screen } = await renderWithQuery(<Writing />);

  const box = screen.getByLabelText('Message');
  const long = 'bar '.repeat(2_000);

  await box.click();
  await userEvent.keyboard('{End}');

  expect([
    paste(box.element(), [], 'bar'),
    paste(box.element(), [], long),
  ]).toEqual([true, false]);

  const remove = screen.getByRole('button', { name: 'Remove Pasted text.txt' });

  await expect.element(remove).toBeVisible();
  await expect.element(box).toHaveValue('foo ');

  await screen.getByRole('button', { name: 'Keep as text' }).click();

  await expect.element(remove).not.toBeInTheDocument();
  await expect.element(box).toHaveValue(`foo ${long}`);
});

test('a long paste can no longer become text once its file is gone', async () => {
  stubFetch(() => Response.json({ default: null, models: [] }));

  const { screen } = await renderWithQuery(<Writing />);

  paste(screen.getByLabelText('Message').element(), [], 'a'.repeat(6_000));

  const keep = screen.getByRole('button', { name: 'Keep as text' });

  await expect.element(keep).toBeVisible();
  await screen.getByRole('button', { name: 'Remove Pasted text.txt' }).click();
  await expect.element(keep).not.toBeInTheDocument();
});

test('a long paste stays text when no more files fit', async () => {
  stubFetch(() => Response.json({ default: null, models: [] }));

  const { screen } = await renderWithQuery(
    composer({ attachments: [...files, ...files.slice(0, 1)] })
  );

  expect(
    paste(screen.getByLabelText('Message').element(), [], 'a'.repeat(6_000))
  ).toBe(true);
});
