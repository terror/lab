import { renderWithQuery, stubFetch } from '@/test/helpers';
import { wordDocument } from '@/test/word';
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

async function open() {
  const state = { stale: false, versions: [saved(1)] };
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

      if (state.stale) {
        return Response.json({ error: 'foo' }, { status: 409 });
      }

      const next = saved(state.versions.length + 1);

      state.versions = [next, ...state.versions];

      return Response.json({ id: 'bar', ...next }, { status: 201 });
    }

    if (pathname.startsWith('/api/uploads/')) {
      return new Response(wordDocument);
    }

    if (pathname === '/api/conversations/1/documents/upload-1') {
      return Response.json({
        id: state.versions.length > 1 ? 'bar' : null,
        name: 'foo.docx',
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

  const { screen } = await renderWithQuery(
    <div style={{ display: 'flex', height: 600 }}>
      <RouterProvider router={router as never} />
    </div>
  );

  await expect
    .element(screen.getByText('foo', { exact: true }), { timeout: 30_000 })
    .toBeInTheDocument();

  return { requests, router, screen, state };
}

test('typing in a Word file saves it, also when leaving', async () => {
  const { requests, router, screen } = await open();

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

test('a file someone else changed is not overwritten', async () => {
  const { screen, state } = await open();

  state.stale = true;

  await screen.getByText('foo', { exact: true }).click({ force: true });
  await userEvent.keyboard('bar');

  await expect
    .element(screen.getByRole('button', { name: 'Download my copy' }), {
      timeout: 30_000,
    })
    .toBeVisible();

  state.versions = [saved(2), ...state.versions];

  await screen.getByRole('button', { name: 'Open the latest' }).click();

  await expect
    .element(screen.getByRole('button', { name: 'Version 2' }))
    .toBeVisible();
}, 90_000);
