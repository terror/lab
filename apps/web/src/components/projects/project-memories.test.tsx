import { Toaster } from '@/components/ui/sonner';
import { useProjects } from '@/lib/data/projects';
import { renderWithQuery, stubFetch } from '@/test/helpers';
import { expect, test } from 'vitest';

import { ProjectMemories } from './project-memories';

function Project() {
  useProjects();

  return (
    <>
      <ProjectMemories projectId={7} />
      <Toaster />
    </>
  );
}

test('a memory forgotten in a project can be undone', async () => {
  const memory = { id: 'foo', project: { id: 7, name: 'bar' }, text: 'baz' };

  stubFetch((url, init) => {
    if (url.pathname === '/api/projects') {
      return new Promise(() => {});
    }

    return Response.json({
      memories: init?.method === 'DELETE' ? [] : [memory],
    });
  });

  const { screen } = await renderWithQuery(<Project />);

  await screen.getByRole('button', { name: 'Forget baz' }).click();

  await expect.element(screen.getByText('No memories yet')).toBeVisible();
  await expect
    .element(screen.getByRole('button', { name: 'Undo' }))
    .toBeVisible();
});
