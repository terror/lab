import { undoToast } from '@/lib/feel/notify';
import {
  type QueryClient,
  queryOptions,
  useQuery,
} from '@tanstack/react-query';
import type { InferResponseType } from 'hono/client';

import { call, client } from './client';
import { OPENING_FRESH_MS } from './conversations';
import { invalidateAll, useRefreshMutation } from './mutations';

export type ListedProject = InferResponseType<
  typeof client.projects.$get,
  200
>['projects'][number];

export type Project = Pick<ListedProject, 'id' | 'instructions' | 'name'>;

export const projectsQueryOptions = queryOptions({
  queryKey: ['projects'],
  queryFn: ({ signal }) =>
    call(client.projects.$get(undefined, { init: { signal } })),
  staleTime: OPENING_FRESH_MS,
});

export function useProjects() {
  return useQuery(projectsQueryOptions);
}

export function useProject(id: number) {
  return useQuery({
    ...projectsQueryOptions,
    select: ({ projects }) => projects.find((project) => project.id === id),
  });
}

export function movedToast(
  queryClient: QueryClient,
  to: number | null,
  onUndo: () => unknown
) {
  if (to === null) {
    undoToast('Removed from project.', onUndo);
    return;
  }

  const name = queryClient
    .getQueryData(projectsQueryOptions.queryKey)
    ?.projects.find((project) => project.id === to)?.name;

  undoToast(`Moved to ${name ?? 'project'}.`, onUndo);
}

export async function createProject(name: string) {
  const { project } = await call(client.projects.$post({ json: { name } }));

  return project;
}

export async function updateProject({
  id,
  ...json
}: Pick<Project, 'id'> & Partial<Pick<Project, 'instructions' | 'name'>>) {
  const { project } = await call(
    client.projects[':id'].$patch({ json, param: { id: String(id) } })
  );

  return project;
}

export async function deleteProject(id: number) {
  await call(client.projects[':id'].$delete({ param: { id: String(id) } }));
}

export function useProjectSave<T>(
  mutationFn: (value: T) => Promise<Project>,
  onSaved?: (value: T) => void
) {
  return useRefreshMutation(mutationFn, {
    onSuccess: async (_, queryClient, value) => {
      await invalidateAll(queryClient, [projectsQueryOptions.queryKey]);
      onSaved?.(value);
    },
  });
}
