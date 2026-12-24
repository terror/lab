import { renderWithQuery, requestUrl, stubFetch } from '@/test/helpers';
import { expect, test } from 'vitest';
import { userEvent } from 'vitest/browser';

import { ProjectFiles } from './project-files';

test('files are added to a project and removed after confirming', async () => {
  const fetch = stubFetch((_url, init) =>
    init?.method === 'GET'
      ? Response.json({
          files: [{ id: 2, name: 'foo', size: 3, uploadId: null }],
        })
      : Response.json({}, { status: 201 })
  );

  const { screen } = await renderWithQuery(<ProjectFiles projectId={1} />);

  await expect.element(screen.getByText('foo')).toBeVisible();

  await userEvent.upload(
    screen.getByLabelText('Project files'),
    new File(['baz'], 'bar.txt', { type: 'text/plain' })
  );

  await screen.getByRole('button', { name: 'Remove foo' }).click();
  await screen.getByRole('button', { exact: true, name: 'Remove' }).click();

  await expect
    .poll(() =>
      fetch.mock.calls.flatMap(([url, init]) =>
        init?.method === 'GET'
          ? []
          : [[init?.method, requestUrl(url).pathname, init?.body]]
      )
    )
    .toEqual([
      [
        'POST',
        '/api/projects/1/files',
        JSON.stringify({ name: 'bar.txt', text: 'baz' }),
      ],
      ['DELETE', '/api/projects/1/files/2', undefined],
    ]);
});
