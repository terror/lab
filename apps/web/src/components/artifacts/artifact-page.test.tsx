import { artifactIdParam } from '@/lib/data/artifact-ids';
import {
  captureFrame,
  drag,
  fetchedPaths,
  renderWithQuery,
  requestUrl,
  sent,
  sentPaths,
  stubFetch,
} from '@/test/helpers';
import { QueryClient } from '@tanstack/react-query';
import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '@tanstack/react-router';
import { expect, test } from 'vitest';
import { userEvent } from 'vitest/browser';

import { ArtifactPage } from './artifact-page';

function renderPage(
  artifactId: string,
  version = 1,
  pinned = true,
  summary: { running?: boolean; shared?: boolean } = {},
  access: { chat?: boolean; guest?: boolean; owned?: boolean } = {}
) {
  const state = { failing: false };

  const fetch = stubFetch(({ pathname }) => {
    if (state.failing) {
      return Response.json({ error: 'foo' }, { status: 502 });
    }

    if (pathname === '/api/projects') {
      return Response.json({
        projects: [
          { chats: 0, id: 7, instructions: '', name: 'foo' },
          { chats: 0, id: 8, instructions: '', name: 'qux' },
        ],
      });
    }

    if (pathname === '/api/conversations/pins') {
      return Response.json({
        pins: pinned
          ? [
              {
                artifactId: 'bar',
                conversationId: 1,
                projectId: 7,
                seenVersion: 1,
                title: 'baz',
                version,
              },
            ]
          : [],
      });
    }

    if (pathname === '/api/conversations/1/artifacts/bar/copy') {
      return Response.json({ id: 2 }, { status: 201 });
    }

    if (pathname === '/api/conversations/1/artifacts/bar') {
      return Response.json({
        content: `<script type="application/json" id="lab-tweaks">[{"type":"color","name":"foo","label":"Foo","value":0}]</script><p>foo</p>`,
        ...access,
        title: 'baz',
        version,
      });
    }

    if (pathname === '/api/conversations/people') {
      return Response.json({
        people: ['qux', 'bob'].map((name) => ({ id: name, image: null, name })),
      });
    }

    if (pathname === '/api/conversations/1/artifacts/bar/people') {
      return Response.json({
        people: [{ id: 'qux', image: null, name: 'qux' }],
      });
    }

    if (pathname === '/api/conversations/1/artifacts/bar/sources') {
      return Response.json({
        sources: [
          { error: null, minutes: 5, name: 'foo', url: 'https://foo.test/bar' },
          { error: 'qux', minutes: 1, name: 'bob', url: 'https://bob.test/' },
        ],
      });
    }

    if (pathname === '/api/conversations/1/artifacts/bar/versions') {
      return Response.json({
        versions: [
          { at: new Date().toISOString(), title: 'baz', version: 2 },
          { at: new Date().toISOString(), title: 'bob', version: 1 },
        ],
      });
    }

    if (pathname === '/api/conversations/1/artifacts/bar/versions/1') {
      return Response.json({ content: '<p>qux</p>', title: 'bob', version: 1 });
    }

    if (pathname === '/api/conversations/1') {
      return Response.json({ forks: [], id: 1, projectId: null, ...summary });
    }

    if (pathname === '/api/conversations/1/abort') {
      return Response.json({
        withdrawn: [{ attachments: [], content: '> baz\n\nfoo' }],
      });
    }

    if (pathname === '/api/conversations/1/messages') {
      return Response.json({ id: 1 }, { status: 202 });
    }

    if (pathname.endsWith('/restore')) {
      return new Response(null, { status: 204 });
    }

    if (pathname.startsWith('/api/conversations/1/artifacts/bar/pin')) {
      return new Response(null, { status: 204 });
    }

    return Response.json({ error: 'Conversation not found' }, { status: 404 });
  });

  const root = createRootRoute();

  const chat = createRoute({ getParentRoute: () => root, id: 'chat' });

  const page = createRoute({
    component: ArtifactPage,
    getParentRoute: () => chat,
    params: {
      parse: (params) => ({
        artifactId: artifactIdParam(params.artifactId),
        conversationId: Number(params.conversationId),
      }),
    },
    path: '/apps/$conversationId/$artifactId',
  });

  const router = createRouter({
    history: createMemoryHistory({
      initialEntries: [`/apps/1/${artifactId}`],
    }),
    routeTree: root.addChildren([chat.addChildren([page])]),
  });

  return {
    fetch,
    rendered: renderWithQuery(
      <RouterProvider router={router} />,
      new QueryClient({ defaultOptions: { queries: { retry: false } } })
    ),
    state,
  };
}

test('an app opens as a page that moves between projects or leaves them', async () => {
  const { fetch, rendered } = renderPage('bar');

  const { screen } = await rendered;

  await expect
    .element(screen.getByRole('heading', { name: 'baz' }))
    .toBeVisible();
  await expect.element(screen.getByTitle('baz')).toBeInTheDocument();
  await expect
    .element(screen.getByRole('link', { name: 'Open chat' }))
    .toHaveAttribute('href', '/c/1');

  await screen.getByRole('button', { name: 'Move to project' }).click();

  await expect
    .element(screen.getByRole('menuitemradio', { name: 'foo' }))
    .toHaveAttribute('aria-checked', 'true');

  await screen.getByRole('menuitemradio', { name: 'qux' }).click();

  await screen.getByRole('button', { name: 'Move to project' }).click();

  await screen.getByRole('menuitem', { name: 'Remove from project' }).click();

  await expect
    .poll(() => sent(fetch, 'PUT', 'DELETE'))
    .toEqual([
      ['PUT', '/api/conversations/1/artifacts/bar/pin', '{"projectId":8}'],
      ['DELETE', '/api/conversations/1/artifacts/bar/pin', undefined],
    ]);
});

test('an app is shared with people without its chat', async () => {
  const { fetch, rendered } = renderPage('bar');

  const { screen } = await rendered;

  await screen.getByRole('button', { name: 'Options for baz' }).click();
  await screen.getByRole('menuitem', { name: 'Share' }).click();

  await expect
    .element(screen.getByRole('checkbox', { name: 'qux' }))
    .toBeChecked();

  await screen.getByRole('checkbox', { name: 'bob' }).click();
  await screen.getByRole('button', { name: 'Save' }).click();

  await expect
    .poll(() => sent(fetch, 'PUT'))
    .toEqual([
      [
        'PUT',
        '/api/conversations/1/artifacts/bar/people',
        '{"people":["qux","bob"]}',
      ],
    ]);
});

test('an address an app reads is seen and removed from its menu', async () => {
  const { fetch, rendered } = renderPage('bar');

  const { screen } = await rendered;

  await screen.getByRole('button', { name: 'Options for baz' }).click();
  await screen.getByRole('menuitem', { name: 'Live data' }).click();

  await expect
    .poll(() =>
      screen
        .getByRole('dialog')
        .getByRole('listitem')
        .elements()
        .map(({ textContent }) => textContent)
    )
    .toEqual([
      'https://foo.test/barRead every 5 minutes while the app is open',
      'https://bob.test/qux',
    ]);

  await screen.getByRole('button', { name: 'Remove foo' }).click();
  await screen
    .getByRole('alertdialog')
    .getByRole('button', { name: 'Remove' })
    .click();

  await expect
    .poll(() => sent(fetch, 'DELETE'))
    .toEqual([
      ['DELETE', '/api/conversations/1/artifacts/bar/sources/foo', undefined],
    ]);
});

test('an app is deleted forever from its menu', async () => {
  const { fetch, rendered } = renderPage('bar');

  const { screen } = await rendered;

  await screen.getByRole('button', { name: 'Options for baz' }).click();
  await screen.getByRole('menuitem', { name: 'Delete app' }).click();
  await screen.getByRole('button', { name: 'Delete forever' }).click();

  await expect
    .poll(() => sent(fetch, 'DELETE'))
    .toEqual([['DELETE', '/api/conversations/1/artifacts/bar', undefined]]);
});

test('someone an app is shared with can use it or leave it', async () => {
  const { rendered } = renderPage(
    'bar',
    2,
    false,
    {},
    { chat: false, guest: true, owned: false }
  );

  const { screen } = await rendered;

  await expect.element(screen.getByTitle('baz')).toBeInTheDocument();

  const buttons = screen
    .getByRole('button')
    .elements()
    .map((button) => button.getAttribute('aria-label'));

  const links = screen.getByRole('link').elements();

  await screen.getByRole('button', { name: 'Options for baz' }).click();

  expect({
    buttons,
    items: screen
      .getByRole('menuitem')
      .elements()
      .map(({ textContent }) => textContent),
    links,
  }).toEqual({
    buttons: ['Options for baz'],
    items: ['Add to home', 'Make your own', 'Download', 'Leave app'],
    links: [],
  });
});

test('an app whose chat was deleted can be used but not changed by asking', async () => {
  const { rendered } = renderPage('bar', 2, false, {}, { chat: false });

  const { screen } = await rendered;

  const menu = screen.getByRole('button', { name: 'Options for baz' });

  await expect
    .element(screen.getByRole('button', { name: 'Move to project' }))
    .toBeVisible();

  const buttons = screen
    .getByRole('banner')
    .getByRole('button')
    .elements()
    .map((button) => button.getAttribute('aria-label'));

  const links = screen.getByRole('link').elements();

  await menu.click();

  expect({
    buttons,
    items: screen
      .getByRole('menuitem')
      .elements()
      .map(({ textContent }) => textContent),
    links,
  }).toEqual({
    buttons: ['Tweak app', 'Move to project', 'Options for baz'],
    items: [
      'Share',
      'Add to home',
      'Rename',
      'Live data',
      'Make your own',
      'Download',
      'Delete app',
    ],
    links: [],
  });
});

test('an open app stays when a refresh fails', async () => {
  const { rendered, state } = renderPage('bar');

  const { client, screen } = await rendered;

  await expect
    .element(screen.getByRole('heading', { name: 'baz' }))
    .toBeVisible();

  state.failing = true;

  await client.refetchQueries();
  await new Promise((resolve) => setTimeout(resolve, 100));

  await expect
    .element(screen.getByRole('heading', { name: 'baz' }))
    .toBeVisible();
  await expect
    .element(screen.getByText('This app isn’t available'))
    .not.toBeInTheDocument();
});

test('an app that is gone is unavailable', async () => {
  const { rendered } = renderPage('qux');

  const { screen } = await rendered;

  await expect
    .element(screen.getByText('This app isn’t available'))
    .toBeVisible();
  await expect
    .element(screen.getByRole('link', { name: 'Open Trash' }))
    .toHaveAttribute('href', '/settings?section=trash');
});

test('an app link whose id is not an artifact id fetches nothing', async () => {
  const { fetch, rendered } = renderPage('..%2F..%2Ffoo%3F');

  const { screen } = await rendered;

  await expect.element(screen.getByText('Not Found')).toBeVisible();

  expect(fetchedPaths(fetch)).toEqual([]);
});

test('an app updated since it was last opened shows its new version and is marked seen', async () => {
  const { fetch, rendered } = renderPage('bar', 2);

  const { screen } = await rendered;

  await expect
    .poll(() => screen.getByRole('banner').element().textContent)
    .toBe('bazv2');

  await expect
    .poll(() => sentPaths(fetch, 'POST'))
    .toEqual(['/api/conversations/1/artifacts/bar/pin/seen']);
});

test('an unpinned app shows its version without rolling up to it', async () => {
  const texts: (string | null)[] = [];

  const observer = new MutationObserver(() =>
    texts.push(document.querySelector('header')?.textContent ?? null)
  );

  observer.observe(document.body, {
    characterData: true,
    childList: true,
    subtree: true,
  });

  const { fetch, rendered } = renderPage('bar', 2, false);

  const { screen } = await rendered;

  await expect
    .poll(() => screen.getByRole('banner').element().textContent)
    .toBe('bazv2');

  observer.disconnect();

  expect({
    posts: sent(fetch, 'POST'),
    rolled: texts.some((text) => text?.includes('v0') || text?.includes('v1')),
  }).toEqual({ posts: [], rolled: false });
});

test.for([
  [false, 'foo'],
  [true, '@Lab foo'],
] as const)(
  'an app is changed from its page, shared: %s',
  async ([shared, asked]) => {
    const { fetch, rendered } = renderPage('bar', 1, true, { shared });

    const { screen } = await rendered;

    await screen.getByRole('button', { name: 'Change app' }).click();

    await expect
      .element(screen.getByRole('textbox', { name: 'Message' }))
      .toHaveFocus();

    await userEvent.keyboard('foo{Enter}');

    await expect
      .poll(() =>
        fetch.mock.calls.flatMap(([input, init]) =>
          requestUrl(input).pathname === '/api/conversations/1/messages' &&
          typeof init?.body === 'string'
            ? [JSON.parse(init.body)]
            : []
        )
      )
      .toEqual([
        {
          attachments: [],
          content: `> baz\n\n${asked}`,
          requestId: expect.any(String),
          steer: true,
        },
      ]);

    await expect
      .element(screen.getByRole('textbox', { name: 'Message' }))
      .toHaveValue('');
  }
);

test('stopping a change puts queued messages back in the composer', async () => {
  const { rendered } = renderPage('bar', 1, true, { running: true });

  const { screen } = await rendered;

  await screen.getByRole('button', { name: 'Change app' }).click();
  await screen.getByRole('button', { name: 'Stop' }).click();

  await expect
    .element(screen.getByRole('textbox', { name: 'Message' }))
    .toHaveValue('foo');
});

test('files dropped on an app are attached to the change you ask for', async () => {
  const { rendered } = renderPage('bar', 1, false);

  const { screen } = await rendered;

  await screen.getByRole('button', { name: 'Change app' }).click();

  drag('drop', screen.getByRole('heading').element(), 'foo.txt');

  await expect
    .element(screen.getByRole('button', { name: 'Remove foo.txt' }))
    .toBeVisible();
});

test('an earlier version of an app is previewed and restored', async () => {
  const { fetch, rendered } = renderPage('bar', 2, false);

  const { screen } = await rendered;

  await screen.getByRole('button', { name: 'Version 2' }).click();
  await screen.getByRole('menuitemradio', { name: /^Version 1/ }).click();

  await expect
    .element(screen.getByRole('heading', { name: 'bob' }))
    .toBeVisible();

  await screen.getByRole('button', { name: 'Restore' }).click();

  await expect
    .element(screen.getByRole('heading', { name: 'baz' }))
    .toBeVisible();

  expect(sentPaths(fetch, 'POST')).toEqual([
    '/api/conversations/1/artifacts/bar/versions/1/restore',
  ]);
});

test('an app is renamed or copied from its menu', async () => {
  const { fetch, rendered } = renderPage('bar');

  const { screen } = await rendered;

  const menu = screen.getByRole('button', { name: 'Options for baz' });

  await menu.click();
  await screen.getByRole('menuitem', { name: 'Rename' }).click();
  await screen.getByRole('textbox', { name: 'Name' }).fill('foo');
  await screen.getByRole('button', { name: 'Save' }).click();

  await expect.element(screen.getByRole('dialog')).not.toBeInTheDocument();

  await menu.click();
  await screen.getByRole('menuitem', { name: 'Make your own' }).click();

  await expect
    .poll(() => sent(fetch, 'PATCH', 'POST'))
    .toEqual([
      ['PATCH', '/api/conversations/1/artifacts/bar', '{"title":"foo"}'],
      ['POST', '/api/conversations/1/artifacts/bar/copy', undefined],
    ]);
});

test('an app’s controls are tried out and then saved', async () => {
  const { fetch, rendered } = renderPage('bar');

  const { screen } = await rendered;

  await screen.getByRole('button', { name: 'Tweak app' }).click();
  await screen.getByRole('button', { name: 'Green' }).click();
  await screen.getByRole('button', { name: 'Save' }).click();

  await expect
    .element(screen.getByRole('region', { name: 'Tweaks' }))
    .not.toBeInTheDocument();

  expect(sent(fetch, 'PATCH')).toEqual([
    ['PATCH', '/api/conversations/1/artifacts/bar', '{"tweaks":{"foo":3}}'],
  ]);
});

test('a control changed while saving stays open', async () => {
  const { fetch, rendered } = renderPage('bar');

  const { screen } = await rendered;

  await screen.getByRole('button', { name: 'Tweak app' }).click();
  await screen.getByRole('button', { name: 'Green' }).click();

  const held = Promise.withResolvers<Response>();

  fetch.mockReturnValueOnce(held.promise);

  const save = screen.getByRole('button', { name: 'Save' });
  const blue = screen.getByRole('button', { name: 'Blue' });

  await save.click();
  await blue.click();

  held.resolve(Response.json({}));

  await expect.element(save).toBeEnabled();
  await expect.element(blue).toHaveAttribute('aria-pressed', 'true');
});

test('picking the version you are on keeps the controls you changed', async () => {
  const { rendered } = renderPage('bar', 2, false);

  const { screen } = await rendered;

  const green = screen.getByRole('button', { name: 'Green' });

  await screen.getByRole('button', { name: 'Tweak app' }).click();
  await green.click();
  await screen.getByRole('button', { name: 'Version 2' }).click();
  await screen.getByRole('menuitemradio', { name: /^Version 2/ }).click();

  await expect.element(screen.getByRole('menu')).not.toBeInTheDocument();
  await expect.element(green).toHaveAttribute('aria-pressed', 'true');
});

test('an earlier version that can’t load says so', async () => {
  const { rendered, state } = renderPage('bar', 2, false);

  const { screen } = await rendered;

  await screen.getByRole('button', { name: 'Version 2' }).click();

  const earlier = screen.getByRole('menuitemradio', { name: /^Version 1/ });

  await expect.element(earlier).toBeVisible();

  state.failing = true;

  await earlier.click();

  await expect
    .element(screen.getByText('Couldn’t load version 1'))
    .toBeVisible();

  await screen.getByRole('button', { name: 'Options for baz' }).click();

  await expect
    .poll(() =>
      screen
        .getByRole('menuitem')
        .elements()
        .map(({ textContent }) => textContent)
    )
    .toEqual([
      'Share',
      'Add to home',
      'Rename',
      'Live data',
      'Make your own',
      'Delete app',
    ]);
});

test('versions that can’t load are retried from their menu', async () => {
  const { rendered, state } = renderPage('bar', 2, false);

  const { screen } = await rendered;

  const versions = screen.getByRole('button', { name: 'Version 2' });

  await expect.element(versions).toBeVisible();

  state.failing = true;

  await versions.click();

  await expect
    .element(screen.getByText('Couldn’t load versions.'))
    .toBeVisible();

  state.failing = false;

  await screen.getByRole('menuitem', { name: 'Retry' }).click();

  await expect
    .element(screen.getByRole('menuitemradio', { name: /^Version 1/ }))
    .toBeVisible();
});

test('a part of an app you point at is quoted in the change you ask for', async () => {
  const ports = captureFrame();

  const { rendered } = renderPage('bar', 1, false);

  const { screen } = await rendered;

  await expect.poll(() => ports).toHaveLength(1);

  const [port] = ports;

  const picking: unknown[] = [];

  port?.addEventListener('message', ({ data }) => {
    if (data.type === 'picking') {
      picking.push(data.on);
    }
  });
  port?.start();

  const button = screen.getByRole('button', { name: 'Point at a part' });

  await button.click();
  await userEvent.keyboard('{Escape}');
  await button.click();

  await expect.poll(() => picking).toEqual([true, false, true]);

  port?.postMessage({ html: 'foo', label: 'qux', path: 'foo', type: 'picked' });

  await expect
    .element(screen.getByRole('list', { name: 'Quotes' }))
    .toHaveTextContent('Part of the app “baz”: qux');

  await expect.element(screen.getByRole('textbox')).toHaveFocus();
  await expect.element(button).toHaveAttribute('aria-pressed', 'false');
});

test('looking at an earlier version stops pointing at a part', async () => {
  const { rendered } = renderPage('bar', 2, false);

  const { screen } = await rendered;

  const button = screen.getByRole('button', { name: 'Point at a part' });

  await button.click();
  await screen.getByRole('button', { name: 'Version 2' }).click();
  await screen.getByRole('menuitemradio', { name: /^Version 1/ }).click();
  await screen.getByRole('button', { name: 'Back to latest' }).click();

  await expect.element(button).toHaveAttribute('aria-pressed', 'false');
});

test('restoring a version leaves another one you opened since', async () => {
  const { fetch, rendered } = renderPage('bar', 3, false);

  const { screen } = await rendered;

  const restore = screen.getByRole('button', { name: 'Restore' });

  await screen.getByRole('button', { name: 'Version 3' }).click();
  await screen.getByRole('menuitemradio', { name: /^Version 1/ }).click();
  await expect.element(restore).toBeEnabled();

  const held = Promise.withResolvers<Response>();

  fetch.mockReturnValueOnce(held.promise);

  await restore.click();
  await screen.getByRole('button', { name: 'Version 1' }).click();
  await screen.getByRole('menuitemradio', { name: /^Version 2/ }).click();

  held.resolve(new Response(null, { status: 204 }));

  await expect.element(restore).toBeEnabled();
  await expect
    .element(screen.getByText('You’re looking at version 2'))
    .toBeVisible();
});
