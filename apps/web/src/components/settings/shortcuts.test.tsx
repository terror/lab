import { renderWithQuery, stubFetch } from '@/test/helpers';
import { defaultPreferences } from '@lab/protocol/preferences';
import { expect, test, vi } from 'vitest';
import { userEvent } from 'vitest/browser';

import { Shortcuts } from './shortcuts';

test('a shortcut can be changed and reset', async () => {
  const saved: unknown[] = [];

  let preferences = defaultPreferences;

  stubFetch((_url, init) => {
    if (typeof init?.body === 'string') {
      const change = JSON.parse(init.body);

      saved.push(change);
      preferences = { ...preferences, ...change };
    }

    return Response.json({ preferences });
  });

  const { screen } = await renderWithQuery(<Shortcuts />);

  const search = screen.getByRole('button', { name: 'Change Search shortcut' });

  await search.click();

  await userEvent.keyboard('j');

  await expect
    .element(screen.getByRole('alert'))
    .toHaveTextContent('Use ⌘ with a letter, number, or symbol.');

  await userEvent.keyboard('{Control>},{/Control}');

  await expect
    .element(screen.getByRole('alert'))
    .toHaveTextContent('⌘, is already used for Settings.');

  await userEvent.keyboard('{Control>}{Shift>}n{/Shift}{/Control}');

  await expect
    .element(screen.getByRole('alert'))
    .toHaveTextContent('⌘⇧N is already used by your Mac or browser.');

  await userEvent.keyboard('{Control>}j{/Control}');

  await expect.element(search).toHaveTextContent('⌘J');

  await screen.getByRole('button', { name: 'Reset' }).click();

  await expect.element(search).toHaveTextContent('⌘K');

  await expect
    .poll(() => saved)
    .toEqual([{ shortcuts: { search: 'CmdOrCtrl+KeyJ' } }, { shortcuts: {} }]);
});

test('escape keeps the shortcut', async () => {
  stubFetch(() => Response.json({ preferences: defaultPreferences }));

  const { screen } = await renderWithQuery(<Shortcuts />);

  const search = screen.getByRole('button', { name: 'Change Search shortcut' });

  await search.click();

  await expect
    .element(screen.getByRole('button', { name: 'Press keys for Search' }))
    .toHaveTextContent('Press keys…');

  await userEvent.keyboard('{Escape}');

  await expect.element(search).toHaveTextContent('⌘K');
});

test('the shortcut to ask from anywhere can be changed and turned off', async () => {
  let shortcut: unknown = 'Alt+Shift+Space';

  const invoke = vi.fn(
    async (command: string, args: Record<string, unknown>) => {
      if (command === 'change_ask_shortcut') {
        ({ shortcut } = args);
      }

      return shortcut;
    }
  );

  vi.stubGlobal('labDesktop', {
    commands: ['ask_shortcut', 'change_ask_shortcut', 'set_shortcuts'],
    invoke,
  });

  stubFetch(() => Response.json({ preferences: defaultPreferences }));

  const { screen } = await renderWithQuery(<Shortcuts />);

  const ask = screen.getByRole('button', {
    name: 'Change Ask from anywhere shortcut',
  });

  await expect.element(ask).toHaveTextContent('⌥⇧Space');

  await ask.click();

  await userEvent.keyboard('{Meta>}j{/Meta}');

  await expect
    .element(screen.getByRole('alert'))
    .toHaveTextContent('Use ⌥ or ⌃ with a letter, number, symbol, or Space.');

  await userEvent.keyboard('{Control>}j{/Control}');

  await expect.element(ask).toHaveTextContent('⌃J');

  await ask.click();

  await userEvent.keyboard('{Backspace}');

  await expect.element(ask).toHaveTextContent('Off');

  expect(
    invoke.mock.calls.filter(([command]) => command === 'change_ask_shortcut')
  ).toEqual([
    ['change_ask_shortcut', { shortcut: 'Control+KeyJ' }],
    ['change_ask_shortcut', { shortcut: null }],
  ]);
});
