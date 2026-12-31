import type { ToolChoice } from '@lab/protocol/connectors';
import { queryOptions } from '@tanstack/react-query';
import type { InferResponseType } from 'hono/client';

import { call, client } from './client';
import { type FieldStatuses, useRefreshMutation } from './mutations';

type ConnectorsState = InferResponseType<typeof client.connectors.$get, 200>;

export type Connector = ConnectorsState['connectors'][number];

export type ConnectorTool = Extract<
  Connector['state'],
  { kind: 'connected' }
>['tools'][number];

export type ConnectorFields = Pick<Connector, 'name' | 'url'> & {
  apiKey?: string;
};

export const connectorsQueryOptions = queryOptions({
  queryKey: ['connectors'],
  queryFn: ({ signal }) =>
    call(client.connectors.$get(undefined, { init: { signal } })),
  refetchInterval: ({ state }) =>
    state.data?.connectors.some(
      (connector) => connector.state.kind === 'connecting'
    )
      ? 2_000
      : false,
});

export const connectorServicesQueryOptions = queryOptions({
  queryKey: ['connector-services'],
  queryFn: ({ signal }) =>
    call(client.connectors.services.$get(undefined, { init: { signal } })),
});

export function createConnector({ apiKey, name, url }: ConnectorFields) {
  return call(
    client.connectors.$post({
      json: { apiKey: apiKey?.trim() || undefined, name, url },
    })
  );
}

export function changeConnectorKey({
  apiKey,
  id,
}: {
  apiKey: string;
  id: number;
}) {
  return call(
    client.connectors[':id'].key.$put({
      json: { apiKey },
      param: { id: String(id) },
    })
  );
}

export function authorizeUrl(id: number) {
  return `/api/connectors/${id}/authorize`;
}

export function openSignIn(id: number) {
  window.location.assign(authorizeUrl(id));
}

export function setConnectorEnabled({
  enabled,
  id,
}: {
  enabled: boolean;
  id: number;
}) {
  return call(
    client.connectors[':id'].$patch({
      json: { enabled },
      param: { id: String(id) },
    })
  );
}

export function chooseTools({
  choices,
  id,
  trustReadOnly,
}: {
  choices: Record<string, ToolChoice>;
  id: number;
  trustReadOnly?: boolean;
}) {
  return call(
    client.connectors[':id'].tools.$put({
      json: { choices, trustReadOnly },
      param: { id: String(id) },
    })
  );
}

export function reconnectConnector(id: number) {
  return call(
    client.connectors[':id'].reconnect.$post({ param: { id: String(id) } })
  );
}

export function deleteConnector(id: number) {
  return call(client.connectors[':id'].$delete({ param: { id: String(id) } }));
}

export function useConnectorsUpdate<T, F extends string = never>(
  mutationFn: (value: T) => Promise<ConnectorsState>,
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
    set: connectorsQueryOptions.queryKey,
  });
}
