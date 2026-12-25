import { renderWithQuery, stubFetch } from '@/test/helpers';
import { afterEach, expect, test } from 'vitest';

import { ProjectFiles } from './project-files';

afterEach(() => {
  delete window.ReactNativeWebView;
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

test('the phone app shares a project file instead of opening it in a signed-out browser', async () => {
  stubFetch(() =>
    Response.json({
      files: [{ id: 1, name: 'foo.pdf', size: 1, uploadId: 'bar' }],
    })
  );

  const web = await link();

  window.ReactNativeWebView = { postMessage: () => undefined };

  expect([web, await link()]).toEqual([null, 'foo.pdf']);
});
