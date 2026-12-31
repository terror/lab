import { assertNever } from '@lab/protocol/assert';
import type { ToolDetails } from '@lab/protocol/details';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';

import { action } from '../actions/action';
import { found } from '../http/found';
import type { ConnectorState } from './connections';
import {
  addConnector,
  connectorFields,
  deleteConnector,
  listConnectors,
  updateConnector,
} from './service';

function saved(state: ConnectorState) {
  if (state.kind === 'error') {
    return { error: state.message, status: state.kind, tools: 0 };
  }

  return {
    error: null,
    status: state.kind,
    tools: state.kind === 'connected' ? state.tools.length : 0,
  };
}

type ConnectorSummary = ToolDetails<'connector_list'>['connectors'][number];

async function summaries(ownerId: string) {
  return (await listConnectors(ownerId)).connectors.map(
    ({ state, url, ...connector }) => ({
      ...connector,
      ...saved(state),
      host: new URL(url).host,
    })
  );
}

export async function requireConnector(ownerId: string, connectorId: number) {
  const connectors = await summaries(ownerId);

  return found(
    connectors.find((connector) => connector.id === connectorId),
    'Connector not found'
  );
}

function describeStatus(connector: ConnectorSummary) {
  switch (connector.status) {
    case 'connected':
      return `connected, ${connector.tools} tools`;
    case 'connecting':
      return 'connecting';
    case 'error':
      return `failed to connect: ${connector.error}`;
    case 'off':
      return 'turned off';
    case 'unauthorized':
      return connector.hasKey
        ? 'needs the user to change its API key in Settings → Connectors'
        : 'needs the user to sign in from Settings → Connectors';
    default:
      return assertNever(connector.status);
  }
}

function line(connector: ConnectorSummary) {
  return `- [${connector.id}] ${connector.name} (${connector.host}): ${describeStatus(connector)}`;
}

const id = z.number().int().min(1).describe('The id of the connector.');

const name = connectorFields.shape.name.describe(
  'A short name for the connector.'
);

export const connectorList = action({
  effect: 'read',
  name: 'connector_list',
  input: z.object({}),
  run: async ({ ownerId }) => {
    const connectors = await summaries(ownerId);

    return { count: connectors.length, connectors };
  },
  say: ({ connectors }) =>
    connectors.map(line).join('\n') || 'The user has no connectors.',
});

export const connectorAdd = action({
  effect: 'change',
  name: 'connector_add',
  input: z.object({
    name,
    url: z
      .string()
      .min(1)
      .pipe(connectorFields.shape.url)
      .describe('The MCP server URL.'),
  }),
  run: async ({ ownerId }, input) => {
    const added = await addConnector(ownerId, input);

    return { connector: await requireConnector(ownerId, added.id) };
  },
  say: ({ connector }) => `Added the connector.\n${line(connector)}`,
});

export const connectorUpdate = action({
  effect: 'change',
  name: 'connector_update',
  input: z.object({
    enabled: z
      .boolean()
      .optional()
      .describe('Whether its tools are available.'),
    id,
    name: name.optional(),
  }),
  run: async ({ ownerId }, { id: connectorId, ...change }) => {
    if (change.enabled === undefined && change.name === undefined) {
      throw new HTTPException(400, {
        message: 'Pass a name or whether it is enabled.',
      });
    }

    await updateConnector(ownerId, connectorId, change);

    return { connector: await requireConnector(ownerId, connectorId) };
  },
  say: ({ connector }) => `Updated the connector.\n${line(connector)}`,
});

export const connectorRemove = action({
  effect: 'remove',
  name: 'connector_remove',
  input: z.object({ id }),
  run: async ({ ownerId }, { id: connectorId }) => {
    const connector = await requireConnector(ownerId, connectorId);

    await deleteConnector(ownerId, connectorId);

    return { connector };
  },
  say: ({ connector }) => `Removed the connector.\n${line(connector)}`,
});
