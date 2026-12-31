import { renderWithRouter, stubFetch } from '@/test/helpers';
import { expect, test } from 'vitest';

import { ProjectMenu } from './project-menu';

test('deleting a project navigates away from a chat inside it', async () => {
  stubFetch(({ pathname }) =>
    pathname === '/api/conversations/8'
      ? Response.json({ id: 8, projectId: 7, running: false, title: 'bar' })
      : new Response(null, { status: 204 })
  );

  const { router, screen } = await renderWithRouter(
    () => (
      <ProjectMenu
        onRename={() => undefined}
        project={{ id: 7, instructions: '', name: 'foo' }}
      />
    ),
    { path: '/c/8', route: '/c/$id' }
  );

  await screen.getByRole('button', { name: 'Options for foo' }).click();
  await screen.getByRole('menuitem', { name: 'Delete' }).click();

  await expect.poll(() => router.state.location.pathname).toBe('/');
});
