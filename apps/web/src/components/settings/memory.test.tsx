import { Toaster } from '@/components/ui/sonner';
import { renderWithQuery, requestUrl, stubFetch } from '@/test/helpers';
import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRouter,
} from '@tanstack/react-router';
import { expect, test } from 'vitest';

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

  await screen.getByRole('button', { name: 'Edit foo' }).click();

  const input = screen.getByRole('textbox', { name: 'Memory' });

  await expect.element(input).toHaveValue('foo');

  await input.fill('baz');
  await screen.getByRole('button', { name: 'Save' }).click();

  await expect.element(screen.getByText('baz')).toBeVisible();

  await expect
    .element(screen.getByRole('form', { name: 'Edit memory' }))
    .not.toBeInTheDocument();

  expect(
    fetch.mock.calls.flatMap(([url, init]) =>
      init?.method === 'PATCH' ? [[requestUrl(url).pathname, init.body]] : []
    )
  ).toEqual([
    ['/api/memory/bar', JSON.stringify({ details: 'qux', text: 'baz' })],
  ]);
});

test('a deleted memory comes back with Undo', async () => {
  const memory = {
    chat: { id: 7, title: 'baz' },
    createdAt: 0,
    id: 'bar',
    project: { id: 8, name: 'qux' },
    text: 'foo',
  };

  const fetch = stubFetch((_, init) =>
    Response.json({
      instructions: '',
      memories: init?.method === 'DELETE' ? [] : [memory],
      merges: [],
      referenceChats: false,
    })
  );

  const router = createRouter({
    history: createMemoryHistory(),
    routeTree: createRootRoute({
      component: () => (
        <>
          <Memory />
          <Toaster />
        </>
      ),
    }),
  });

  const { screen } = await renderWithQuery(<RouterProvider router={router} />);

  await expect
    .element(screen.getByRole('link', { name: 'baz' }))
    .toHaveAttribute('href', '/c/7');

  await expect
    .element(screen.getByRole('link', { name: 'qux' }))
    .toHaveAttribute('href', '/projects/8');

  await screen.getByRole('button', { name: 'Forget foo' }).click();
  await screen.getByRole('button', { name: 'Undo' }).click();

  await expect
    .poll(() =>
      fetch.mock.calls.flatMap(([input, init]) =>
        init?.method === 'DELETE' || init?.method === 'POST'
          ? [[init.method, requestUrl(input).pathname, init.body]]
          : []
      )
    )
    .toEqual([
      ['DELETE', '/api/memory/bar', undefined],
      [
        'POST',
        '/api/memory',
        JSON.stringify({ chatId: 7, projectId: 8, text: 'foo' }),
      ],
    ]);
});

test('merged memories can be undone or kept', async () => {
  const fetch = stubFetch((_, init) =>
    Response.json({
      instructions: '',
      memories: [{ createdAt: 0, id: 'foo', stale: true, text: 'foo' }],
      merges:
        init?.method === 'DELETE'
          ? []
          : [{ from: ['bar', 'baz'], id: 'foo', text: 'qux' }],
      referenceChats: false,
    })
  );

  const { screen } = await renderWithQuery(<Memory />);

  await expect.element(screen.getByText('From “bar” and “baz”')).toBeVisible();
  await expect.element(screen.getByText('May be out of date')).toBeVisible();

  await screen.getByRole('button', { name: 'Undo' }).click();
  await screen.getByRole('button', { name: 'Keep' }).click();

  await expect
    .element(screen.getByText('Lab merged some memories'))
    .not.toBeInTheDocument();

  expect(
    fetch.mock.calls.flatMap(([url, init]) =>
      init?.method === 'POST' || init?.method === 'DELETE'
        ? [[init.method, requestUrl(url).pathname]]
        : []
    )
  ).toEqual([
    ['POST', '/api/memory/merges/undo'],
    ['DELETE', '/api/memory/merges'],
  ]);
});
