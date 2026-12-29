import { Toaster } from '@/components/ui/sonner';
import {
  renderWithQuery,
  renderWithRouter,
  sent,
  stubFetch,
} from '@/test/helpers';
import { expect, test } from 'vitest';
import { userEvent } from 'vitest/browser';

import { Memory } from './memory';

test('a memory is added from a dialog', async () => {
  const memory = { createdAt: 0, id: 'bar', text: 'foo' };

  const fetch = stubFetch((_, init) =>
    Response.json({
      instructions: '',
      memories: init?.method === 'POST' ? [memory] : [],
      merges: [],
      referenceChats: false,
    })
  );

  const { screen } = await renderWithQuery(<Memory />);

  await screen.getByRole('button', { name: 'Add memory' }).click();
  await screen.getByRole('textbox', { name: 'Memory' }).fill('foo');
  await screen.getByRole('button', { name: 'Add', exact: true }).click();

  await expect.element(screen.getByText('foo')).toBeVisible();

  await expect
    .element(screen.getByRole('form', { name: 'Add memory' }))
    .not.toBeInTheDocument();

  const [, init] = fetch.mock.calls.at(-1) ?? [];

  expect(typeof init?.body === 'string' && JSON.parse(init.body)).toEqual({
    details: '',
    text: 'foo',
  });
});

test('a memory is edited from a dialog', async () => {
  const memory = { createdAt: 0, details: 'qux', id: 'bar', text: 'foo' };

  const fetch = stubFetch((_, init) =>
    Response.json({
      instructions: '',
      memories: [
        init?.method === 'PATCH' ? { ...memory, text: 'baz' } : memory,
      ],
      merges: [],
      referenceChats: false,
    })
  );

  const { screen } = await renderWithQuery(<Memory />);

  await screen.getByText('foo').click();

  const input = screen.getByRole('textbox', { name: 'Memory' });

  await expect.element(input).toHaveValue('foo');

  await input.fill('baz');
  await screen.getByRole('button', { name: 'Save' }).click();

  await expect.element(screen.getByText('baz')).toBeVisible();

  await expect
    .element(screen.getByRole('form', { name: 'Edit memory' }))
    .not.toBeInTheDocument();

  expect(sent(fetch, 'PATCH')).toEqual([
    [
      'PATCH',
      '/api/memory/bar',
      JSON.stringify({ details: 'qux', text: 'baz' }),
    ],
  ]);
});

test('a half-finished edit gives way to a newer version of the memory', async () => {
  const memory = { createdAt: 0, id: 'bar', text: 'foo' };

  let details = 'baz';

  stubFetch(() =>
    Response.json({
      instructions: '',
      memories: [{ ...memory, details }],
      merges: [],
      referenceChats: false,
    })
  );

  const { client, screen } = await renderWithQuery(<Memory />);

  const open = screen.getByText('foo');
  const input = screen.getByRole('textbox', { name: 'Details' });

  await open.click();
  await input.fill('qux');
  await userEvent.keyboard('{Escape}');
  await open.click();

  await expect.element(input).toHaveValue('qux');

  await userEvent.keyboard('{Escape}');

  details = 'quux';

  await client.refetchQueries();
  await open.click();

  await expect.element(input).toHaveValue('quux');
});

test('a deleted memory comes back with Undo', async () => {
  const memory = {
    chat: { id: 7, title: 'baz' },
    createdAt: 0,
    id: 'bar',
    project: { id: 8, name: 'qux' },
    text: 'foo',
  };

  const forgotten = { memory: { createdAt: 0, id: 'bar', text: 'foo' } };

  const fetch = stubFetch((_, init) =>
    Response.json({
      ...(init?.method === 'DELETE' && { forgotten }),
      instructions: '',
      memories: init?.method === 'DELETE' ? [] : [memory],
      merges: [],
      referenceChats: false,
    })
  );

  const { screen } = await renderWithRouter(() => (
    <>
      <Memory />
      <Toaster />
    </>
  ));

  await screen.getByText('foo').click();

  await expect
    .element(screen.getByRole('link', { name: 'baz' }))
    .toHaveAttribute('href', '/c/7');

  await expect
    .element(screen.getByRole('link', { name: 'qux' }))
    .toHaveAttribute('href', '/projects/8');

  await screen.getByRole('button', { name: 'Forget', exact: true }).click();
  await screen.getByRole('button', { name: 'Undo' }).click();

  await expect
    .poll(() => sent(fetch, 'DELETE', 'POST'))
    .toEqual([
      ['DELETE', '/api/memory/bar', undefined],
      ['POST', '/api/memory/restore', JSON.stringify(forgotten)],
    ]);
});

test('forgetting a memory moves the focus to its neighbor', async () => {
  let memories = ['foo', 'bar', 'baz'].map((text, index) => ({
    createdAt: -index,
    id: text,
    text,
  }));

  stubFetch(({ pathname }, init) => {
    if (init?.method === 'DELETE') {
      memories = memories.filter(({ id }) => !pathname.endsWith(id));
    }

    return Response.json({
      forgotten: {},
      instructions: '',
      memories,
      merges: [],
      referenceChats: false,
    });
  });

  const { screen } = await renderWithQuery(<Memory />);

  await screen.getByRole('button', { name: 'Forget foo' }).click();

  await expect.element(screen.getByText('foo')).not.toBeInTheDocument();
  await expect
    .element(screen.getByRole('button', { name: /^bar/ }))
    .toHaveFocus();

  await screen.getByText('bar').click();
  await screen.getByRole('button', { name: 'Forget', exact: true }).click();

  await expect.element(screen.getByText('bar')).not.toBeInTheDocument();
  await expect
    .element(screen.getByRole('button', { name: /^baz/ }))
    .toHaveFocus();
});

test('merged and outdated memories are looked over from one line', async () => {
  const fetch = stubFetch((_, init) =>
    Response.json({
      instructions: '',
      memories: [
        { createdAt: 0, id: 'foo', text: 'foo' },
        { createdAt: 0, details: 'baz', id: 'bar', stale: true, text: 'bar' },
      ],
      merges:
        init?.method === 'DELETE'
          ? []
          : [{ from: ['qux', 'quux'], id: 'foo', text: 'foo' }],
      referenceChats: false,
    })
  );

  const { screen } = await renderWithQuery(<Memory />);

  await screen
    .getByRole('button', {
      name: /^Lab merged 2 memories into 1.*1 may be out of date$/,
    })
    .click();

  await expect.element(screen.getByText('“qux”')).toBeVisible();

  await screen.getByRole('button', { name: 'Keep bar' }).click();
  await screen.getByRole('button', { name: 'Undo all merges' }).click();
  await screen.getByRole('button', { name: 'Keep all merges' }).click();

  await expect.element(screen.getByText('“qux”')).not.toBeInTheDocument();

  expect(sent(fetch, 'PATCH', 'POST', 'DELETE')).toEqual([
    [
      'PATCH',
      '/api/memory/bar',
      JSON.stringify({ details: 'baz', text: 'bar' }),
    ],
    ['POST', '/api/memory/merges/undo', undefined],
    ['DELETE', '/api/memory/merges', undefined],
  ]);
});

function names(name: string, count: number) {
  return Array.from({ length: count }, (_, index) => `${name} ${index}`);
}

test('a long list is previewed, opened in full and searched', async () => {
  const project = { id: 7, name: 'Foo' };

  const memories = [
    ...Array.from({ length: 8 }, (_, index) => ({
      createdAt: -index,
      id: `every-${index}`,
      text: `bar ${index}`,
    })),
    ...Array.from({ length: 5 }, (_, index) => ({
      createdAt: -index,
      id: `project-${index}`,
      project,
      text: `baz ${index}`,
    })),
  ];

  stubFetch((_, init) =>
    Response.json({
      instructions: '',
      memories:
        init?.method === 'POST'
          ? [...memories, { createdAt: 1, id: 'qux', text: 'qux' }]
          : memories,
      merges: [],
      referenceChats: false,
    })
  );

  const { screen } = await renderWithQuery(<Memory />);

  const rows = () =>
    screen
      .getByRole('button', { name: /^Forget / })
      .elements()
      .map((row) => row.getAttribute('aria-label')?.replace('Forget ', ''));

  await expect.poll(rows).toEqual([...names('bar', 6), ...names('baz', 3)]);

  await screen.getByRole('button', { name: 'Show all in Every chat' }).click();

  await expect.poll(rows).toEqual(names('bar', 8));

  await screen.getByRole('button', { name: 'All', exact: true }).click();
  await screen.getByRole('button', { name: 'Show all in Foo' }).click();

  await expect.poll(rows).toEqual(names('baz', 5));

  await screen.getByRole('textbox', { name: 'Search memories' }).fill('foo 4');

  await expect.poll(rows).toEqual(['baz 4']);

  await screen.getByRole('button', { name: 'Add memory' }).click();
  await screen
    .getByRole('textbox', { name: 'Memory', exact: true })
    .fill('qux');
  await screen.getByRole('button', { name: 'Add', exact: true }).click();

  await expect
    .poll(rows)
    .toEqual(['qux', ...names('bar', 5), ...names('baz', 3)]);
});
