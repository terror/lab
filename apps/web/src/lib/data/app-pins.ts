import { queryOptions, useQuery } from '@tanstack/react-query';
import type { InferResponseType } from 'hono/client';

import { call, client } from './client';
import { conversationsQueryKey } from './conversations';
import { useRefreshMutation } from './mutations';
import { movedToast } from './projects';

export type PinnedApp = InferResponseType<
  typeof client.conversations.pins.$get,
  200
>['pins'][number];

export const pinsQueryOptions = queryOptions({
  queryKey: [...conversationsQueryKey, 'pins'],
  queryFn: ({ signal }) =>
    call(client.conversations.pins.$get(undefined, { init: { signal } })),
});

export function usePins(projectId: number | null) {
  return useQuery({
    ...pinsQueryOptions,
    select: ({ pins }) => pins.filter((pin) => pin.projectId === projectId),
  });
}

export function usePin(conversationId: number, artifactId: string) {
  return useQuery({
    ...pinsQueryOptions,
    select: ({ pins }) =>
      pins.find(
        (pin) =>
          pin.conversationId === conversationId && pin.artifactId === artifactId
      ),
  });
}

export function usePinUpdate(conversationId: number, artifactId: string) {
  const param = { artifactId, id: String(conversationId) };

  const { pin } = client.conversations[':id'].artifacts[':artifactId'];

  const options = { invalidate: [pinsQueryOptions.queryKey] };

  return {
    see: useRefreshMutation(() => call(pin.seen.$post({ param })), options),
  };
}

export function useMoveApp(conversationId: number, artifactId: string) {
  const param = { artifactId, id: String(conversationId) };

  const { pin } = client.conversations[':id'].artifacts[':artifactId'];

  const move = useRefreshMutation(
    async ({ to }: { from: number | null; to: number | null }) => {
      if (to === null) {
        await call(pin.$delete({ param }));
        return;
      }

      await call(pin.$put({ json: { projectId: to }, param }));
    },
    {
      invalidate: [pinsQueryOptions.queryKey],
      onSuccess: (_, queryClient, { from, to }) => {
        movedToast(queryClient, to, () => move.mutate({ from: to, to: from }));
      },
      scope: `app:${conversationId}:${artifactId}`,
    }
  );

  return move;
}
