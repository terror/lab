import { setStorageUser, writeStored } from '@/lib/storage';
import { listedChat, renderWithRouter, stubFetch } from '@/test/helpers';
import { renderSection, renderSidebar } from '@/test/sidebar';
import { QueryClient } from '@tanstack/react-query';
import { expect, test } from 'vitest';

import { ProjectsSection } from './projects-section';

test('a sidebar list that fails to load can be retried, and stays when a refresh fails', async () => {
  const state = { failing: true };

  stubFetch(() =>
    state.failing
      ? new Response(null, { status: 500 })
      : Response.json({
          chats: [],
          projects: [{ chats: 0, id: 1, instructions: '', name: 'foo' }],
          runs: [],
          waiting: [],
        })
  );

  const { client, screen } = await renderSection(
    <ProjectsSection
      onAll={() => undefined}
      onProject={() => undefined}
      selected={undefined}
    />
  );

  await expect
    .element(screen.getByRole('alert'))
    .toHaveTextContent('Couldn’t load projects.');

  state.failing = false;

  await screen.getByRole('button', { name: 'Retry' }).click();

  await expect.element(screen.getByText('foo')).toBeVisible();
  await expect.element(screen.getByRole('alert')).not.toBeInTheDocument();

  state.failing = true;

  await client.invalidateQueries({ queryKey: ['projects'] });

  await new Promise((resolve) => setTimeout(resolve, 100));

  await expect.element(screen.getByRole('alert')).not.toBeInTheDocument();
});

test('a collapsed projects section shows a load error', async () => {
  setStorageUser('foo');
  writeStored('projects-collapsed', true);

  stubFetch(() => new Response(null, { status: 500 }));

  const { screen } = await renderSection(
    <ProjectsSection
      onAll={() => undefined}
      onProject={() => undefined}
      selected={undefined}
    />
  );

  await expect
    .element(screen.getByRole('alert'))
    .toHaveTextContent('Couldn’t load projects.');
});

test('a project’s chats that fail to load can be retried', async () => {
  const projects = {
    projects: [{ chats: 1, id: 1, instructions: '', name: 'bar' }],
  };

  const answers = [new Response(null, { status: 500 })];

  stubFetch(({ pathname }) => {
    if (pathname === '/api/conversations') {
      return (
        answers.shift() ??
        Response.json({ conversations: [listedChat(1, 'foo')], next: null })
      );
    }

    return Response.json({ chats: [], ...projects, runs: [], waiting: [] });
  });

  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  client.setQueryData(['projects'], projects);

  const { screen } = await renderWithRouter(
    () => (
      <ProjectsSection
        onAll={() => undefined}
        onProject={() => undefined}
        selected={undefined}
      />
    ),
    { client, path: '/projects/1' }
  );

  await expect
    .element(screen.getByRole('alert'))
    .toHaveTextContent('Couldn’t load chats.');

  await screen.getByRole('button', { name: 'Retry' }).click();

  await expect.element(screen.getByRole('link', { name: 'foo' })).toBeVisible();
});

test('clicking the open project collapses and expands its chats', async () => {
  const { screen } = await renderSidebar();

  const project = screen.getByRole('link', { name: 'foo', exact: true });

  await expect.element(screen.getByText('bar')).toBeVisible();

  await project.click();

  await expect.element(screen.getByText('bar')).not.toBeInTheDocument();
  await expect.element(project).toHaveAttribute('aria-expanded', 'false');

  await project.click();

  await expect.element(screen.getByText('bar')).toBeVisible();
});

test('opening the open project in a new tab keeps its chats shown', async () => {
  const { screen } = await renderSidebar();

  const project = screen.getByRole('link', { name: 'foo', exact: true });

  await expect.element(screen.getByText('bar')).toBeVisible();

  const prevented: boolean[] = [];

  window.addEventListener(
    'click',
    (event) => {
      prevented.push(event.defaultPrevented);
      event.preventDefault();
    },
    { once: true }
  );

  await project.click({ modifiers: ['Meta'] });

  await expect.element(project).toHaveAttribute('aria-expanded', 'true');

  expect(prevented).toEqual([false]);
});

test('a project says a chat in it needs you until its chats are shown', async () => {
  const { screen } = await renderSidebar({
    waiting: [{ id: 1, projectId: 7, title: 'bar' }],
  });

  await expect.element(screen.getByText('bar')).toBeVisible();

  const project = document.querySelector('[data-project-row]');

  const shown = project?.textContent;

  await screen.getByRole('link', { name: 'foo', exact: true }).click();

  await expect
    .element(screen.getByRole('link', { name: 'fooNeeds you' }))
    .toBeVisible();

  expect(shown).toBe('foo');
});

test('clicking a project from one of its chats opens the project', async () => {
  const { router, screen } = await renderSidebar({ path: '/c/1' });

  await expect.element(screen.getByText('bar')).toBeVisible();

  await screen.getByRole('link', { name: 'foo', exact: true }).click();

  await expect.poll(() => router.state.location.pathname).toBe('/projects/7');

  await expect.element(screen.getByText('bar')).toBeVisible();
});

test('a project keeps its chats open while one of them loads', async () => {
  const { screen } = await renderSidebar({ pending: 'chat' });

  const project = screen.getByRole('link', { name: 'foo', exact: true });

  await expect.element(screen.getByText('bar')).toBeVisible();

  screen
    .getByRole('link', { name: 'bar' })
    .element()
    .dispatchEvent(
      new MouseEvent('click', { bubbles: true, cancelable: true })
    );

  await expect.element(project).not.toHaveAttribute('aria-current');

  expect(screen.getByRole('link', { name: 'bar' }).query()).not.toBeNull();
});

test('a project keeps its chats open while the opened chat loads', async () => {
  const { screen } = await renderSidebar({ pending: 'summary' });

  await expect.element(screen.getByText('bar')).toBeVisible();

  screen
    .getByRole('link', { name: 'bar' })
    .element()
    .dispatchEvent(
      new MouseEvent('click', { bubbles: true, cancelable: true })
    );

  await expect
    .element(screen.getByRole('link', { name: 'bar' }))
    .toHaveAttribute('aria-current', 'page');
});
