import { undoToast } from '@/lib/feel/notify';
import { type UnsentKey, changeUnsent, useUnsent } from '@/lib/storage';
import { queryOptions } from '@tanstack/react-query';
import type { InferResponseType } from 'hono/client';

import { call, client } from './client';
import { type FieldStatuses, useRefreshMutation } from './mutations';

type SkillsState = InferResponseType<typeof client.skills.$get, 200>;

export type Skill = SkillsState['skills'][number];

export type SkillFields = Pick<Skill, 'description' | 'instructions' | 'name'>;

export const skillsQueryOptions = queryOptions({
  queryKey: ['skills'],
  queryFn: ({ signal }) =>
    call(client.skills.$get(undefined, { init: { signal } })),
});

export function createSkill(json: SkillFields) {
  return call(client.skills.$post({ json }));
}

export function updateSkill({
  id,
  ...json
}: Partial<SkillFields> & { id: string }) {
  return call(client.skills[':id'].$patch({ json, param: { id } }));
}

export function useSkillsUpdate<T, F extends string = never>(
  mutationFn: (value: T) => Promise<SkillsState>,
  {
    fields,
    onSaved,
  }: {
    fields?: FieldStatuses<F>;
    onSaved?: (value: T) => void;
  } = {}
) {
  return useRefreshMutation(mutationFn, {
    fields,
    onSuccess: (_, _queryClient, value) => onSaved?.(value),
    set: skillsQueryOptions.queryKey,
  });
}

export function useDeleteSkill() {
  const restore = useSkillsUpdate(createSkill);

  return useRefreshMutation(
    ({ id }: Skill) => call(client.skills[':id'].$delete({ param: { id } })),
    {
      onSuccess: (_, _queryClient, { description, instructions, name }) =>
        undoToast('Skill deleted.', () =>
          restore.mutate({ description, instructions, name })
        ),
      set: skillsQueryOptions.queryKey,
    }
  );
}

function skillKey(composer: number | string): UnsentKey<string | undefined> {
  return { empty: undefined, name: `skill:${composer}` };
}

export function settleSkill(
  composer: number | string,
  sent: string | undefined
) {
  changeUnsent(skillKey(composer), (current) =>
    current === sent ? undefined : current
  );
}

export function useUnsentSkill(composer: number | string) {
  return useUnsent(skillKey(composer));
}
