import { Toaster } from '@/components/ui/sonner';
import type { Connector } from '@/lib/data/connectors';
import { connector as foo } from '@/test/connectors';
import { renderWithQuery, sent, stubFetch } from '@/test/helpers';
import type { ToolChoice } from '@lab/protocol/connectors';
import { expect, test } from 'vitest';

import { ConnectorTools } from './connector-tools';

const connector = foo as Connector;

function tools(count: number, readOnly: boolean, choice: ToolChoice = 'ask') {
  return Array.from({ length: count }, (_, index) => ({
    choice,
    description: 'baz',
    name: `${readOnly ? 'get' : 'set'}-${index}`,
    readOnly,
  }));
}

async function setup(shown: Connector['tools']) {
  const fetch = stubFetch(() => Response.json({ connectors: [] }));

  const { screen } = await renderWithQuery(
    <>
      <ConnectorTools connector={{ ...connector, tools: shown }} />
      <Toaster />
    </>
  );

  const choose = async (label: string, choice: string) => {
    await screen.getByRole('button', { exact: true, name: label }).click();
    await screen.getByRole('menuitemradio', { name: choice }).click();
  };

  const bodies = () =>
    sent(fetch, 'PUT').map(([, , body]) =>
      typeof body === 'string' ? JSON.parse(body) : body
    );

  return { bodies, choose, screen };
}

test('one tool can be used without asking', async () => {
  const { bodies, choose } = await setup(connector.tools);

  await choose('quux: Ask first', 'Without asking');

  await expect.poll(bodies).toEqual([{ choices: { quux: 'allow' } }]);
});

test('turning a group off can be undone', async () => {
  const { bodies, choose, screen } = await setup([
    ...tools(1, true, 'allow'),
    { ...tools(2, true)[1]!, choice: 'off' },
  ]);

  await choose('Read-only: Mixed', 'Off');
  await screen.getByRole('button', { name: 'Undo' }).click();

  await expect.poll(bodies).toEqual([
    { choices: { 'get-0': 'off', 'get-1': 'off' }, trustReadOnly: false },
    { choices: { 'get-0': 'allow', 'get-1': 'off' }, trustReadOnly: false },
  ]);
});

test('using a whole group without asking is confirmed first', async () => {
  const { bodies, choose, screen } = await setup(tools(2, false));

  await choose('May make changes: Ask first', 'Without asking');

  await expect
    .element(
      screen.getByRole('alertdialog', {
        name: 'Stop asking before changes in foo?',
      })
    )
    .toBeVisible();

  expect(bodies()).toEqual([]);

  await screen.getByRole('button', { name: 'Stop asking' }).click();

  await expect
    .poll(bodies)
    .toEqual([{ choices: { 'set-0': 'allow', 'set-1': 'allow' } }]);
});

test('a long list stays folded until it is opened or searched', async () => {
  const { screen } = await setup([...tools(5, true), ...tools(5, false)]);

  const shown = () =>
    screen
      .getByRole('listitem')
      .elements()
      .filter((item) => !item.closest('[data-sonner-toaster]')).length;

  const before = shown();

  await screen.getByRole('button', { name: 'Read-only 5 tools' }).click();

  const opened = shown();

  await screen.getByLabelText('Search tools').fill('set 3');

  expect([before, opened, shown()]).toEqual([0, 5, 1]);
});
