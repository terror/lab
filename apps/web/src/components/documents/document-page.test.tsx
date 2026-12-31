import { Toaster } from '@/components/ui/sonner';
import { workbookWithTable } from '@/test/excel';
import { renderWithQuery, stubFetch } from '@/test/helpers';
import { wordDocument } from '@/test/word';
import { documentTypes } from '@lab/protocol/schemas';
import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '@tanstack/react-router';
import { expect, test, vi } from 'vitest';
import { userEvent } from 'vitest/browser';

import { DocumentPage } from './document-page';

vi.mock('@/lib/data/auth', async (original) => ({
  ...(await original<typeof import('@/lib/data/auth')>()),
  useUser: () => ({ email: 'foo@bar.com', id: 'foo', name: 'foo' }),
}));

const author = { id: 'foo', name: 'foo' };

function saved(version: number) {
  return {
    savedAt: new Date(version * 1000).toISOString(),
    uploadId: `upload-${version}`,
    version,
  };
}

const layout =
  '.flex { display: flex } .flex-col { flex-direction: column } .flex-1 { flex: 1 } .h-full { height: 100% } .relative { position: relative }';

async function open({
  content,
  kind,
  mimeType = documentTypes[kind],
  versions = [saved(1)],
}: {
  content: Blob;
  kind: keyof typeof documentTypes;
  mimeType?: string;
  versions?: ReturnType<typeof saved>[];
}) {
  const state = {
    restored: Promise.resolve(),
    refusal: 0,
    versions,
  };
  const requests = new Array<string>();

  const load = window.fetch;

  stubFetch(async (url, init) => {
    const { pathname } = url;

    if (!pathname.startsWith('/api/')) {
      return load(url, init);
    }

    const method = init?.method ?? 'GET';

    if (method === 'POST' || method === 'PUT') {
      requests.push(`${method} ${pathname}`);

      if (state.refusal > 0) {
        return Response.json({ error: 'foo' }, { status: state.refusal });
      }

      if (pathname.endsWith('/restore')) {
        await state.restored;
      }

      const next = saved(state.versions.length + 1);

      state.versions = [next, ...state.versions];

      return Response.json({ id: 'bar', ...next }, { status: 201 });
    }

    if (pathname.startsWith('/api/uploads/')) {
      return new Response(content);
    }

    if (pathname === '/api/conversations/1/documents/upload-1') {
      return Response.json({
        id: state.versions.length > 1 ? 'bar' : null,
        mimeType,
        name: `foo.${kind}`,
        versions: state.versions.map((version) => ({ ...version, author })),
      });
    }

    return Response.json({ preferences: { flags: {}, theme: 'light' } });
  });

  const root = createRootRoute();

  const chat = createRoute({ getParentRoute: () => root, id: 'chat' });

  const page = createRoute({
    component: DocumentPage,
    getParentRoute: () => chat,
    params: {
      parse: ({ conversationId, uploadId }) => ({
        conversationId: Number(conversationId),
        uploadId,
      }),
    },
    path: '/documents/$conversationId/$uploadId',
  });

  const other = createRoute({
    component: () => 'baz',
    getParentRoute: () => root,
    path: '/',
  });

  const router = createRouter({
    history: createMemoryHistory({
      initialEntries: ['/documents/1/upload-1'],
    }),
    routeTree: root.addChildren([chat.addChildren([page]), other]),
  });

  const { client, screen } = await renderWithQuery(
    <div style={{ display: 'flex', height: 600 }}>
      <style>{layout}</style>
      <RouterProvider router={router as never} />
      <Toaster />
    </div>
  );

  return { client, requests, router, screen, state };
}

test('a file Lab can’t edit is unavailable', async () => {
  const { screen } = await open({
    content: wordDocument,
    kind: 'docx',
    mimeType: 'image/png',
  });

  await expect
    .element(screen.getByText('This file isn’t available'))
    .toBeVisible();
});

async function openWord() {
  const opened = await open({ content: wordDocument, kind: 'docx' });

  await expect
    .element(opened.screen.getByText('foo', { exact: true }), {
      timeout: 30_000,
    })
    .toBeInTheDocument();

  return opened;
}

test('typing in a Word file saves it, also when leaving', async () => {
  const { requests, router, screen } = await openWord();

  await screen.getByText('foo', { exact: true }).click({ force: true });
  await userEvent.keyboard('bar');

  await expect
    .element(screen.getByText('Saved', { exact: true }), { timeout: 30_000 })
    .toBeVisible();

  const clipboardData = new DataTransfer();

  clipboardData.setData('text/plain', 'baz');

  document.activeElement?.dispatchEvent(
    new ClipboardEvent('paste', { bubbles: true, clipboardData })
  );

  await router.navigate({ to: '/' });

  expect({ path: router.state.location.pathname, requests }).toEqual({
    path: '/',
    requests: ['POST /api/conversations/1/documents', 'PUT /api/documents/bar'],
  });
}, 90_000);

test('choosing the version already open keeps edits that aren’t saved', async () => {
  const { screen, state } = await openWord();

  await screen.getByText('foo', { exact: true }).click({ force: true });
  await userEvent.keyboard('bar');

  await expect
    .element(screen.getByText('Saved', { exact: true }), { timeout: 30_000 })
    .toBeVisible();

  state.refusal = 503;

  await userEvent.keyboard('baz');

  const failed = screen.getByText('Couldn’t save', { exact: true });

  await expect.element(failed, { timeout: 30_000 }).toBeVisible();

  await screen.getByRole('button', { name: 'Version 2' }).click();
  await screen.getByRole('menuitemradio', { name: /^Version 2/ }).click();

  await expect.element(screen.getByRole('menu')).not.toBeInTheDocument();
  await expect.element(failed).toBeVisible();
}, 90_000);

test('a file someone else changed is not overwritten, also when you keep typing', async () => {
  const { requests, screen, state } = await openWord();

  state.refusal = 409;

  await screen.getByText('foo', { exact: true }).click({ force: true });
  await userEvent.keyboard('bar');

  await expect
    .element(screen.getByRole('button', { name: 'Download my copy' }), {
      timeout: 30_000,
    })
    .toBeVisible();

  await userEvent.keyboard('baz');

  state.versions = [saved(2), ...state.versions];

  await screen
    .getByRole('button', { name: 'Version 1' })
    .click({ timeout: 30_000 });

  expect(requests).toHaveLength(1);

  await screen.getByRole('menuitemradio', { name: /^Version 2/ }).click();

  await expect.poll(() => requests.length).toBe(2);

  await screen.getByRole('button', { name: 'Open the latest' }).click();

  await expect
    .element(screen.getByRole('button', { name: 'Version 2' }))
    .toBeVisible();
}, 90_000);

test('picking a version someone else just saved keeps what isn’t saved yet', async () => {
  const { client, screen, state } = await openWord();

  await screen.getByText('foo', { exact: true }).click({ force: true });
  await userEvent.keyboard('bar');

  await expect
    .element(screen.getByText('Not saved yet', { exact: true }))
    .toBeVisible();

  state.refusal = 409;
  state.versions = [saved(2), ...state.versions];

  await client.invalidateQueries();

  await screen.getByRole('button', { name: 'Version 1' }).click();
  await screen.getByRole('menuitemradio', { name: /^Version 2/ }).click();

  await expect
    .element(screen.getByRole('button', { name: 'Download my copy' }), {
      timeout: 30_000,
    })
    .toBeVisible();
}, 90_000);

async function openExcel() {
  const opened = await open({ content: workbookWithTable, kind: 'xlsx' });

  const cells = opened.screen.getByRole('group', { name: 'foo' });

  await expect.element(cells, { timeout: 30_000 }).toBeInTheDocument();

  await expect
    .element(opened.screen.getByRole('textbox', { name: 'Name box' }))
    .toHaveValue('A1');

  return { ...opened, cells };
}

test('a cell still being typed is saved when leaving', async () => {
  const { cells, requests, router } = await openExcel();

  await cells.click({ position: { x: 120, y: 110 } });
  await userEvent.keyboard('5');
  await router.navigate({ to: '/' });

  expect({ path: router.state.location.pathname, requests }).toEqual({
    path: '/',
    requests: ['POST /api/conversations/1/documents'],
  });
}, 90_000);

test('rows can’t be added to a workbook with a table', async () => {
  const { cells, requests, router, screen } = await openExcel();

  await cells.click({ button: 'right', position: { x: 120, y: 110 } });
  await screen.getByRole('menuitem', { name: 'Insert' }).hover();
  await screen.getByRole('menuitem', { name: 'Insert rows above' }).click();

  await expect
    .element(
      screen.getByText(
        'Lab can’t add or delete rows and columns in a file with tables or sparklines yet.'
      )
    )
    .toBeVisible();

  await expect.element(screen.getByRole('menu')).not.toBeInTheDocument();

  await router.navigate({ to: '/' });

  expect(requests).toEqual([]);
}, 90_000);

test('restoring a version leaves the latest one you went back to', async () => {
  const { requests, screen, state } = await openWord();

  const text = screen.getByText('foo', { exact: true });

  await text.click({ force: true });
  await userEvent.keyboard('bar');

  await expect
    .element(screen.getByText('Saved', { exact: true }), { timeout: 30_000 })
    .toBeVisible();

  const restored = Promise.withResolvers<void>();

  state.restored = restored.promise;

  const latest = screen.getByRole('button', { name: 'Version 2' });

  await latest.click();
  await screen.getByRole('menuitemradio', { name: /^Version 1/ }).click();
  await screen.getByRole('button', { name: 'Restore' }).click();
  await screen.getByRole('button', { name: 'Back to latest' }).click();
  await expect.element(latest).toBeVisible();
  await text.click({ force: true });
  await userEvent.keyboard('baz');

  await expect
    .element(screen.getByText('Not saved yet', { exact: true }))
    .toBeVisible();

  restored.resolve();

  await expect
    .poll(() => requests, { timeout: 30_000 })
    .toEqual([
      'POST /api/conversations/1/documents',
      'POST /api/documents/bar/restore',
      'PUT /api/documents/bar',
    ]);
}, 90_000);

test('a save that fails can be tried again, and leaving before that asks first', async () => {
  const { requests, router, screen, state } = await openWord();

  state.refusal = 500;

  await screen.getByText('foo', { exact: true }).click({ force: true });
  await userEvent.keyboard('bar');

  const retry = screen.getByRole('button', { name: 'Retry' });

  await expect.element(retry, { timeout: 30_000 }).toBeVisible();

  void router.navigate({ to: '/' });

  const leaving = screen.getByRole('alertdialog', {
    name: 'Leave without saving?',
  });

  await leaving.getByRole('button', { name: 'Cancel' }).click();
  await expect.element(leaving).not.toBeInTheDocument();

  state.refusal = 0;
  requests.length = 0;

  await retry.click();

  await expect
    .element(screen.getByText('Saved', { exact: true }), { timeout: 30_000 })
    .toBeVisible();

  expect({ path: router.state.location.pathname, requests }).toEqual({
    path: '/documents/1/upload-1',
    requests: ['POST /api/conversations/1/documents'],
  });
}, 90_000);

test('an earlier version can be restored', async () => {
  const { requests, screen, state } = await open({
    content: wordDocument,
    kind: 'docx',
    versions: [saved(2), saved(1)],
  });

  await screen.getByRole('button', { name: 'Version 2' }).click();
  await screen.getByRole('menuitemradio', { name: /^Version 1/ }).click();

  await expect
    .element(screen.getByText('You’re looking at version 1'))
    .toBeVisible();

  await screen.getByRole('button', { name: 'Restore' }).click();

  await expect
    .element(screen.getByRole('button', { name: 'Version 3' }))
    .toBeVisible();

  expect([requests, state.versions.length]).toEqual([
    ['POST /api/documents/bar/restore'],
    3,
  ]);
}, 90_000);
