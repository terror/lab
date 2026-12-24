import { renderWithQuery, requestUrl, stubFetch } from '@/test/helpers';
import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRouter,
} from '@tanstack/react-router';
import { expect, test } from 'vitest';

import { ProjectNow } from './project-now';

function Now() {
  return <ProjectNow id={7} />;
}

test('a project shows what is happening in it and takes answers', async () => {
  const chat = { projectId: 7, title: 'foo' };

  const fetch = stubFetch((url) =>
    requestUrl(url).pathname === '/api/conversations/unread'
      ? Response.json({
          chats: [
            { ...chat, id: 1, preview: 'bar' },
            { ...chat, id: 2, preview: 'baz', projectId: null },
          ],
          runs: [{ ...chat, id: 3, step: { label: 'qux' } }],
          waiting: [
            {
              ...chat,
              ask: {
                callId: 'a',
                kind: 'question',
                options: ['b', 'c'],
                question: 'd',
              },
              id: 4,
            },
            {
              ...chat,
              ask: { action: 'e', callId: 'f', kind: 'approval', summary: [] },
              id: 5,
            },
          ],
        })
      : new Response(null, { status: 204 })
  );

  const router = createRouter({
    history: createMemoryHistory(),
    routeTree: createRootRoute({ component: Now }),
  });

  const { screen } = await renderWithQuery(<RouterProvider router={router} />);

  await screen.getByRole('button', { name: 'b' }).click();
  await screen.getByRole('button', { name: 'Approve' }).click();

  await expect
    .poll(() =>
      fetch.mock.calls.flatMap(([url, init]) =>
        init?.method === 'POST' ? [[requestUrl(url).pathname, init.body]] : []
      )
    )
    .toEqual([
      [
        '/api/conversations/4/answers',
        JSON.stringify({ answer: 'b', callId: 'a' }),
      ],
      [
        '/api/conversations/5/answers',
        JSON.stringify({ answer: 'approved', callId: 'f' }),
      ],
    ]);

  expect(
    screen
      .getByRole('link')
      .elements()
      .map((link) => [link.getAttribute('href'), link.textContent])
  ).toEqual([
    ['/c/4', 'foo'],
    ['/c/5', 'foo'],
    ['/c/1', 'foobarUnread'],
    ['/c/3', 'fooquxRunning'],
  ]);
});
