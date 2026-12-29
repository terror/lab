import { renderWithQuery, sent, stubFetch } from '@/test/helpers';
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

    const responses: Record<string, unknown> = {
      '/api/models': {
        default: { id: current?.id, provider: current?.provider },
        models: [first, second],
      },
      '/api/workspace/image-models': { chosen: 'foo', models: [] },
      '/api/workspace/models': { allowed: null, models: [], used: [] },
    };

    return Response.json(
      responses[pathname] ?? { invites: [], people: [], removed: [] }
    );
  });

  const { screen } = await renderWithQuery(<Workspace />);

  await screen.getByRole('button', { name: 'Model: Foo 0' }).click();
  await screen.getByRole('menuitemradio', { name: /^Foo 1/ }).click();

  await expect
    .element(screen.getByRole('button', { name: 'Model: Foo 1' }))
    .toBeVisible();

  expect(sent(fetch, 'PUT')).toEqual([
    [
      'PUT',
      '/api/workspace/default-model',
      JSON.stringify({
        id: second?.id,
        provider: second?.provider,
        thinkingLevel: 'off',
      }),
    ],
  ]);
});
