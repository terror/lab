import { notify } from '@/lib/feel/notify';
import { queryOptions } from '@tanstack/react-query';
import type { InferResponseType } from 'hono/client';
import { z } from 'zod';

import { authClient } from './auth';
import { call, client } from './client';
import { useRefreshMutation } from './mutations';

const { agents } = client.mcp;

export type Agent = InferResponseType<
  typeof agents.$get,
  200
>['agents'][number];

export const agentsQueryOptions = queryOptions({
  queryKey: ['agents'],
  queryFn: ({ signal }) => call(agents.$get(undefined, { init: { signal } })),
});

export function allowAgent({
  changes,
  control,
  id,
}: Partial<Pick<Agent, 'changes' | 'control'>> & Pick<Agent, 'id'>) {
  return call(
    agents[':id'].$put({ json: { changes, control }, param: { id } })
  );
}

export function useAllowAgent() {
  return useRefreshMutation(allowAgent, { set: agentsQueryOptions.queryKey });
}

export function agentName(name: string | null | undefined) {
  return name?.trim() || 'a coding agent';
}

export function useDisconnectAgent() {
  return useRefreshMutation(
    ({ id }: Agent) => call(agents[':id'].$delete({ param: { id } })),
    {
      onSuccess: (_, _queryClient, { name }) =>
        notify(`${agentName(name)} disconnected.`),
      set: agentsQueryOptions.queryKey,
    }
  );
}

const requesterSchema = z.object({ client_name: z.string().optional() });

function requesterId(request: string) {
  return new URLSearchParams(request).get('client_id') ?? '';
}

export function requesterQueryOptions(request: string) {
  return queryOptions({
    queryKey: ['agent-request', request],
    queryFn: async ({ signal }) => {
      const { data } = await authClient.$fetch('/oauth2/public-client', {
        query: { client_id: requesterId(request) },
        signal,
      });

      return agentName(requesterSchema.parse(data).client_name);
    },
  });
}

const answerSchema = z.object({ url: z.string() });

export async function answerRequest(
  request: string,
  { accept, changes }: { accept: boolean; changes: boolean }
) {
  const { data } = await authClient.$fetch('/oauth2/consent', {
    body: { accept, oauth_query: request },
    method: 'POST',
  });

  const answer = answerSchema.safeParse(data);

  if (!answer.success) {
    throw new Error('This sign-in expired. Try again from your coding agent.');
  }

  if (accept) {
    await allowAgent({ changes, control: false, id: requesterId(request) });
  }

  return answer.data.url;
}
