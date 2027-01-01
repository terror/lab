import { assertNever } from '@lab/protocol/assert';
import { TOOL_CHOICES } from '@lab/protocol/connectors';
import type { ToolDetails } from '@lab/protocol/details';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';

import { handRouted, operation } from '../actions/operation';
import { found } from '../http/found';
import { table } from '../http/table';
import { positiveId } from '../http/validator';
import type { ConnectorState } from './connections';
import {
  addConnector,
  checkUrl,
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

export const allConnectors = z.object({
  connectors: z.array(
    z.object({
      enabled: z.boolean(),
      hasKey: z.boolean(),
      id: z.number(),
      name: z.string(),
      state: z.discriminatedUnion('kind', [
        z.object({
          kind: z.literal('connected'),
          tools: z.array(
            z.object({
              choice: z.enum(TOOL_CHOICES),
              description: z.string(),
              name: z.string(),
              readOnly: z.boolean(),
            })
          ),
        }),
        z.object({ kind: z.literal('error'), message: z.string() }),
        z.object({ kind: z.enum(['connecting', 'off', 'unauthorized']) }),
      ]),
      trustReadOnly: z.boolean(),
      url: z.string(),
    })
  ),
});

type Listed = z.infer<typeof allConnectors>['connectors'][number];

function stateOf({ hasKey, state }: Listed) {
  switch (state.kind) {
    case 'connected': {
      const count = state.tools.length;

      return `Connected, ${count} ${count === 1 ? 'tool' : 'tools'}`;
    }
    case 'connecting':
      return 'Connecting';
    case 'off':
      return 'Off';
    case 'unauthorized':
      return hasKey
        ? 'This API key doesn’t work. Change it in Settings'
        : 'Sign in to it in Settings';
    case 'error':
      return state.message;
    default:
      return assertNever(state);
  }
}

export function shown({ connectors: rows }: z.infer<typeof allConnectors>) {
  return table(
    ['Connector', 'Name', 'State'],
    rows.map((row) => [String(row.id), row.name, stateOf(row)]),
    'No connectors yet'
  );
}

const SENDING = 'Something an agent read could use it to send things out';

export const connectorNumber = positiveId.describe(
  'Number of the connector, from `lab connectors`'
);

export const takes = { id: 'connector' };

const id = z.number().int().min(1).describe('The id of the connector.');

const name = connectorFields.shape.name.describe(
  'A short name for the connector.'
);

export const connectorList = handRouted({
  effect: 'read',
  name: 'connector_list',
  input: z.object({}),
  run: async ({ ownerId }) => {
    const connectors = await summaries(ownerId);

    return { count: connectors.length, connectors };
  },
  say: ({ connectors }) =>
    connectors.map(line).join('\n') || 'The user has no connectors.',
  chats: { unasked: 'It only reads' },
  agents: { runs: ['connector_list'] },
  commands: [{ name: 'connector_list' }],
});

export const connectorAdd = handRouted({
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
  chats: {
    before: async ({ ownerId }, { name: called, url }) => {
      await checkUrl(ownerId, url);

      return {
        approval: {
          request: {
            action: `Add the “${called}” connector`,
            summary: [url, 'Lab will be able to use its tools in your chats.'],
          },
          when: 'always',
        },
      };
    },
    declined: 'The user declined to add it.',
  },
  agents: { withheld: SENDING },
  commands: [{ name: 'connector_add' }],
});

export const connectorUpdate = operation({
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
  chats: {
    before: async ({ ownerId }, { enabled, id: connectorId, name: called }) => {
      if (enabled !== true) {
        return {};
      }

      const connector = await requireConnector(ownerId, connectorId);

      return {
        approval: {
          request: {
            action: `Turn on the “${connector.name}” connector`,
            summary: [
              connector.host,
              called === undefined ? '' : `Name: ${called}`,
              'Lab will be able to use its tools in your chats.',
            ].filter(Boolean),
          },
          when: 'always',
        },
      };
    },
    declined: 'The user declined to turn it on.',
  },
  agents: {
    runs: ['connector_rename', 'connector_turn_off'],
    withheld: SENDING,
  },
  route: {
    answer: ({ ownerId }) => listConnectors(ownerId),
    fields: {
      enabled: z.boolean().optional(),
      id: connectorNumber,
      name: connectorFields.shape.name.optional(),
    },
    method: 'patch',
    path: '/:id',
    returns: allConnectors,
    summary: 'Change a connector',
  },
  commands: [
    {
      about: 'Rename a connector',
      name: 'connector_rename',
      show: shown,
      takes: { ...takes, name: 'name' },
    },
    {
      about: 'Stop using a connector for now',
      name: 'connector_turn_off',
      set: { enabled: false },
      show: shown,
      takes,
    },
    {
      about: 'Use a connector again',
      name: 'connector_turn_on',
      set: { enabled: true },
      show: shown,
      takes,
    },
  ],
});

export const connectorRemove = operation({
  effect: 'remove',
  name: 'connector_remove',
  input: z.object({ id }),
  run: async ({ ownerId }, { id: connectorId }) => {
    const connector = await requireConnector(ownerId, connectorId);

    await deleteConnector(ownerId, connectorId);

    return { connector };
  },
  say: ({ connector }) => `Removed the connector.\n${line(connector)}`,
  chats: {
    before: async ({ ownerId }, { id: connectorId }) => {
      const connector = await requireConnector(ownerId, connectorId);

      return {
        approval: {
          request: {
            action: `Remove the “${connector.name}” connector`,
            summary: [
              connector.host,
              'Lab will no longer be able to use its tools.',
            ],
          },
          when: 'always',
        },
      };
    },
    declined: 'The user declined to remove it.',
  },
  agents: { runs: ['connector_delete'] },
  route: {
    answer: ({ ownerId }) => listConnectors(ownerId),
    fields: { id: connectorNumber },
    method: 'delete',
    path: '/:id',
    returns: allConnectors,
    summary: 'Delete a connector',
  },
  commands: [
    {
      about: 'Disconnect Lab from a service',
      asks: 'Lab will disconnect from it and forget its sign-in or API key. This can’t be undone.',
      name: 'connector_delete',
      show: shown,
      takes,
    },
  ],
});
