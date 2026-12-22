import { renderWithQuery, requestUrl, stubFetch } from '@/test/helpers';
import { expect, test } from 'vitest';

import { catalog } from '../../../.storybook/fixtures';
import { Workspace } from './workspace';

test('the admin picks the model new chats start with', async () => {
  const [first, second] = catalog.models.map((model, index) => ({
    ...model,
    id: `foo-${index}`,
    name: `Foo ${index}`,
    thinkingLevels: ['off'],
  }));

  let current = first;

  const fetch = stubFetch(({ pathname }, init) => {
    if (init?.method === 'PUT') {
      current = second;

      return new Response(null, { status: 204 });
    }

    return Response.json(
      pathname === '/api/models'
        ? {
            default: { id: current?.id, provider: current?.provider },
            models: [first, second],
          }
        : { canEmail: false, invites: [], people: [] }
    );
  });

  const { screen } = await renderWithQuery(<Workspace />);

  await screen.getByRole('button', { name: 'Model: Foo 0' }).click();
  await screen.getByLabelText('Search models').fill('foo 1');
  await screen.getByRole('menuitem', { name: /^Foo 1/ }).click();

  await expect
    .element(screen.getByRole('button', { name: 'Model: Foo 1' }))
    .toBeVisible();

  expect(
    fetch.mock.calls.flatMap(([input, init]) =>
      init?.method === 'PUT' ? [[requestUrl(input).pathname, init.body]] : []
    )
  ).toEqual([
    [
      '/api/workspace/default-model',
      JSON.stringify({
        id: second?.id,
        provider: second?.provider,
        thinkingLevel: 'off',
      }),
    ],
  ]);
});
