import { ToolConversation } from '@/lib/chat/tool-history';
import { renderWithQuery, renderWithRouter, stubFetch } from '@/test/helpers';
import { expect, test } from 'vitest';

import { DocumentCard } from './document-card';

test('a pdf card shows its first page and opens the pdf', async () => {
  const { screen } = await renderWithQuery(
    <DocumentCard kind='pdf' name='foo.pdf' uploadId='bar' />
  );

  const thumbnail = screen.container.querySelector('img')?.getAttribute('src');

  await screen.getByRole('button', { name: 'Open foo.pdf' }).click();

  await expect
    .element(screen.getByRole('dialog', { name: 'foo.pdf' }))
    .toBeVisible();

  expect(thumbnail && new URL(thumbnail).pathname).toBe(
    '/api/uploads/bar/thumbnail'
  );
});

test('a Word card shows the latest version and links to the editor', async () => {
  stubFetch(() =>
    Response.json({
      documents: [{ id: 'baz', original: 'bar', uploadId: 'qux', version: 2 }],
    })
  );

  const { screen } = await renderWithRouter(() => (
    <ToolConversation value={1}>
      <DocumentCard kind='docx' name='foo.docx' uploadId='bar' />
    </ToolConversation>
  ));

  await screen.getByRole('button', { name: 'Open foo.docx' }).click();

  await expect
    .element(screen.getByRole('link', { name: 'Download' }))
    .toHaveAttribute('href', `${window.location.origin}/api/uploads/qux`);

  await expect
    .element(screen.getByRole('link', { name: 'Edit' }))
    .toHaveAttribute('href', '/documents/1/bar');
});
