import { renderWithQuery, stubFetch } from '@/test/helpers';
import { afterEach, expect, test, vi } from 'vitest';

import { ProjectFiles } from './project-files';

afterEach(() => {
  delete navigator.standalone;
});

async function link() {
  const { screen } = await renderWithQuery(
    <ProjectFiles adding={false} onAdd={() => undefined} projectId={1} />
  );

  const found = screen.getByRole('link');

  await expect.element(found).toBeVisible();

  const download = found.element().getAttribute('download');

  await screen.unmount();

  return download;
}

test('the home screen app shares a project file instead of opening it', async () => {
  stubFetch(() =>
    Response.json({
      files: [{ id: 1, name: 'foo.pdf', size: 1, uploadId: 'bar' }],
    })
  );

  const web = await link();

  navigator.standalone = true;

  vi.spyOn(navigator, 'maxTouchPoints', 'get').mockReturnValue(5);

  expect([web, await link()]).toEqual([null, 'foo.pdf']);
});

test('a project without files says so and still offers to add some', async () => {
  stubFetch(() => Response.json({ files: [] }));

  const { screen } = await renderWithQuery(
    <ProjectFiles adding={false} onAdd={() => undefined} projectId={1} />
  );

  await expect.element(screen.getByText('No files yet')).toBeVisible();
  await expect
    .element(screen.getByRole('button', { name: 'Add files' }))
    .toBeVisible();
});
