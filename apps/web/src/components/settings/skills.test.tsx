import { Toaster } from '@/components/ui/sonner';
import { renderWithQuery, requestUrl, sent, stubFetch } from '@/test/helpers';
import { expect, test } from 'vitest';
import { userEvent } from 'vitest/browser';

import { Skills } from './skills';

const skill = {
  createdAt: 0,
  description: 'bar',
  id: 'qux',
  instructions: 'baz',
  name: 'foo',
  updatedAt: 0,
};

test('a new skill is created in a dialog', async () => {
  const fetch = stubFetch((_, init) =>
    Response.json({ skills: init?.method === 'POST' ? [skill] : [] })
  );

  const { screen } = await renderWithQuery(<Skills />);

  await screen.getByRole('button', { name: 'New skill' }).click();
  await screen.getByLabelText('Name').fill('foo');
  await screen.getByLabelText('When to use it').fill('bar');
  await screen.getByLabelText('Instructions').click();
  await userEvent.keyboard('baz');
  await screen.getByRole('button', { name: 'Create' }).click();

  await expect.element(screen.getByText('foo')).toBeVisible();

  const [, init] = fetch.mock.calls.at(-1) ?? [];

  expect({
    body: typeof init?.body === 'string' && JSON.parse(init.body),
    form: screen.getByRole('form', { name: 'Skill' }).query(),
  }).toEqual({
    body: { description: 'bar', instructions: 'baz', name: 'foo' },
    form: null,
  });
});

test('a half-written skill is still there after closing, until it is cancelled', async () => {
  stubFetch(() => Response.json({ skills: [] }));

  const { screen } = await renderWithQuery(<Skills />);

  const open = screen.getByRole('button', { name: 'New skill' });
  const name = screen.getByLabelText('Name');

  await open.click();
  await name.fill('foo');
  await userEvent.keyboard('{Escape}');

  await expect.element(name).not.toBeInTheDocument();

  await open.click();

  await expect.element(name).toHaveValue('foo');

  await screen.getByRole('button', { name: 'Cancel' }).click();
  await open.click();

  await expect.element(name).toHaveValue('');
});

test('a half-finished edit gives way to a newer version of the skill', async () => {
  let saved = skill;

  stubFetch(() => Response.json({ skills: [saved] }));

  const { client, screen } = await renderWithQuery(<Skills />);

  const open = screen.getByRole('button', { name: 'Edit foo' });
  const instructions = screen.getByLabelText('Instructions');

  await open.click();
  await instructions.fill('quux');
  await userEvent.keyboard('{Escape}');
  await open.click();

  await expect.element(instructions).toHaveValue('quux');

  await userEvent.keyboard('{Escape}');

  saved = { ...skill, instructions: 'corge' };

  await client.refetchQueries();
  await open.click();

  await expect.element(instructions).toHaveValue('corge');
});

test('a skill is edited in a dialog', async () => {
  const fetch = stubFetch(() => Response.json({ skills: [skill] }));

  const { screen } = await renderWithQuery(<Skills />);

  await screen.getByRole('button', { name: 'Edit foo' }).click();
  await screen.getByLabelText('Name').fill('quux');
  await screen.getByRole('button', { name: 'Save' }).click();

  await expect
    .element(screen.getByRole('form', { name: 'Skill' }))
    .not.toBeInTheDocument();

  const [input, init] = fetch.mock.calls.at(-1) ?? [];

  expect({
    body: typeof init?.body === 'string' && JSON.parse(init.body),
    method: init?.method,
    path: input && requestUrl(input).pathname,
  }).toEqual({
    body: { description: 'bar', instructions: 'baz', name: 'quux' },
    method: 'PATCH',
    path: '/api/skills/qux',
  });
});

test('a deleted skill comes back with Undo, even after leaving the page', async () => {
  const deleted = Promise.withResolvers<Response>();

  const fetch = stubFetch((_, init) =>
    init?.method === 'DELETE'
      ? deleted.promise
      : Response.json({ skills: [skill] })
  );

  const { screen } = await renderWithQuery(
    <>
      <Skills />
      <Toaster />
    </>
  );

  await screen.getByRole('button', { name: 'Options for foo' }).click();
  await screen.getByRole('menuitem', { name: 'Delete' }).click();
  await screen.rerender(<Toaster />);

  deleted.resolve(Response.json({ skills: [] }));

  await screen.getByRole('button', { name: 'Undo' }).click();

  await expect
    .poll(() => sent(fetch, 'DELETE', 'POST'))
    .toEqual([
      ['DELETE', '/api/skills/qux', undefined],
      [
        'POST',
        '/api/skills',
        JSON.stringify({
          description: 'bar',
          instructions: 'baz',
          name: 'foo',
        }),
      ],
    ]);
});

test('a skill saved after its dialog closed leaves nothing half-written', async () => {
  const created = Promise.withResolvers<Response>();

  stubFetch((_, init) =>
    init?.method === 'POST' ? created.promise : Response.json({ skills: [] })
  );

  const { screen } = await renderWithQuery(<Skills />);

  await screen.getByRole('button', { name: 'New skill' }).click();
  await screen.getByLabelText('Name').fill('foo');
  await screen.getByLabelText('When to use it').fill('bar');
  await screen.getByLabelText('Instructions').fill('baz');
  await screen.getByRole('button', { name: 'Create' }).click();
  await userEvent.keyboard('{Escape}');

  created.resolve(Response.json({ skills: [skill] }));

  await expect.element(screen.getByText('foo')).toBeVisible();

  await screen.getByRole('button', { name: 'New skill' }).click();

  await expect.element(screen.getByLabelText('Name')).toHaveValue('');
});

test('a taken name is said under it, and any other failure in a toast', async () => {
  const answers = [
    Response.json({ error: 'foo' }, { status: 409 }),
    Response.json({ error: 'bar' }, { status: 400 }),
  ];

  stubFetch((_, init) =>
    init?.method === 'PATCH'
      ? (answers.shift() ?? Response.error())
      : Response.json({ skills: [{ ...skill, name: 'baz' }] })
  );

  const { screen } = await renderWithQuery(
    <>
      <Skills />
      <Toaster />
    </>
  );

  await screen.getByRole('button', { name: 'Edit baz' }).click();

  const name = screen.getByLabelText('Name');
  const save = screen.getByRole('button', { name: 'Save' });
  const toasts = screen.getByRole('region', { name: /Notifications/ });

  await name.fill('qux');
  await save.click();

  await expect.element(screen.getByRole('alert')).toHaveTextContent('foo');

  expect(toasts.element().textContent).toBe('');

  await save.click();

  await expect.element(toasts).toHaveTextContent('bar');
  await expect.element(screen.getByRole('alert')).not.toBeInTheDocument();
  await expect.element(name).toHaveValue('qux');
});
