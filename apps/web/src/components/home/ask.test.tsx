import { renderWithRouter, stubFetch } from '@/test/helpers';
import { defaultPreferences } from '@lab/protocol/preferences';
import { expect, test, vi } from 'vitest';
import { userEvent } from 'vitest/browser';

import { Ask } from './ask';

test('a question opens its chat in the main window and escape closes the box', async () => {
  const invoke = vi.fn(
    async (_command: string, _args: Record<string, unknown>) => null
  );

  vi.stubGlobal('labDesktop', { commands: ['ask_close', 'ask_open'], invoke });

  const model = {
    contextWindow: 1,
    defaultLevel: 'off',
    id: 'foo',
    input: ['text'],
    maker: 'bar',
    name: 'foo',
    provider: 'bar',
    providerName: 'bar',
    thinkingLevels: ['off'],
  };

  const responses: Record<string, unknown> = {
    '/api/conversations': { id: 1 },
    '/api/models': { default: model, models: [model] },
    '/api/preferences': { preferences: defaultPreferences },
  };

  stubFetch(({ pathname }) => Response.json(responses[pathname] ?? {}));

  const { router, screen } = await renderWithRouter(Ask, { path: '/ask' });

  const box = screen.getByRole('textbox');

  await expect.element(box).toHaveFocus();

  await userEvent.keyboard('baz{Enter}');

  await expect
    .poll(() => invoke.mock.calls)
    .toEqual([['ask_open', { tag: 'lab-1' }]]);

  await expect.element(box).toHaveValue('');

  expect(router.state.location.pathname).toBe('/ask');

  await userEvent.keyboard('{Escape}');

  expect(invoke.mock.calls.at(-1)).toEqual(['ask_close', {}]);
});
