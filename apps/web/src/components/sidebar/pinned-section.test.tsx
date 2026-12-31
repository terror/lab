import { fetchedPaths, listedChat, stubFetch } from '@/test/helpers';
import { renderSection, renderSidebar } from '@/test/sidebar';
import { expect, test } from 'vitest';

import { PinnedSection } from './pinned-section';

function pin(id: number, title: string) {
  return { ...listedChat(id, title), pinned: true };
}

test('pinned chats stay listed when a refresh fails', async () => {
  const state = { failing: false };

  stubFetch(() =>
    state.failing
      ? new Response(null, { status: 500 })
      : Response.json({ conversations: [pin(1, 'foo')], next: null })
  );

  const { client, screen } = await renderSection(
    <PinnedSection selected={undefined} />
  );

  await expect.element(screen.getByRole('link', { name: 'foo' })).toBeVisible();

  state.failing = true;

  await client.invalidateQueries({ queryKey: ['conversations'] });

  await new Promise((resolve) => setTimeout(resolve, 100));

  await expect.element(screen.getByRole('link', { name: 'foo' })).toBeVisible();
  await expect.element(screen.getByRole('alert')).not.toBeInTheDocument();
});

test('a next page that fails waits for a retry', async () => {
  const state = { failing: true };

  const fetch = stubFetch(({ searchParams }) => {
    if (!searchParams.has('cursor')) {
      return Response.json({ conversations: [pin(1, 'foo')], next: 'bar' });
    }

    return state.failing
      ? new Response(null, { status: 500 })
      : Response.json({ conversations: [pin(2, 'baz')], next: null });
  });

  const { screen } = await renderSection(
    <PinnedSection selected={undefined} />
  );

  await expect
    .element(screen.getByRole('alert'))
    .toHaveTextContent('Couldn’t load more pinned chats.');

  await new Promise((resolve) => setTimeout(resolve, 100));

  expect(
    fetchedPaths(fetch).filter((path) => path.includes('cursor=bar')).length
  ).toBe(4);

  state.failing = false;

  await screen.getByRole('button', { name: 'Retry' }).click();

  await expect.element(screen.getByRole('link', { name: 'baz' })).toBeVisible();
});

test('pinned chats keep loading past the first page', async () => {
  const { screen } = await renderSidebar({
    pinned: [[pin(5, 'corge')], [pin(6, 'grault')]],
  });

  await expect
    .element(screen.getByRole('link', { name: 'grault' }))
    .toBeVisible();

  expect(
    screen
      .getByRole('navigation', { name: 'Pinned chats' })
      .getByRole('link')
      .elements()
      .map((link) => link.textContent)
  ).toEqual(['corge', 'grault']);
});
