import type { Context } from '@earendil-works/chord/context';
import {
  type ConversationId,
  type ToolExecutionApi,
  defineExtension,
} from '@earendil-works/pi-durable';
import {
  bool,
  int,
  obj,
  opt,
  str,
  errorMessage,
  failure,
  readTool,
  listing,
  once,
  requestApproval,
  text,
  waitingTool,
  whenApproved,
} from '@lab/harness';
import { assertNever } from '@lab/protocol/assert';
import { CONNECTOR_NAME_LENGTH } from '@lab/protocol/lengths';

import { requireChat, requireOwner } from '../core/records';
import { found } from '../http/found';
import type { ConnectorState } from './connections';
import {
  addConnector,
  checkConnector,
  deleteConnector,
  listConnectors,
  updateConnector,
} from './service';

const missing = 'Connector not found';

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

type ConnectorSummary = Awaited<ReturnType<typeof summaries>>[number];

async function summaries(ownerId: string) {
  return (await listConnectors(ownerId)).connectors.map(
    ({ state, url, ...connector }) => ({
      ...connector,
      ...saved(state),
      host: new URL(url).host,
    })
  );
}

async function find(ownerId: string, id: number) {
  return (await summaries(ownerId)).find((connector) => connector.id === id);
}

async function summary(ownerId: string, id: number) {
  return found(await find(ownerId, id), missing);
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
      return assertNever(connector);
  }
}

function line(connector: ConnectorSummary) {
  return `- [${connector.id}] ${connector.name} (${connector.host}): ${describeStatus(connector)}`;
}

const id = int({ description: 'The id of the connector.', minimum: 1 });

const name = str({
  description: 'A short name for the connector.',
  maxLength: CONNECTOR_NAME_LENGTH,
  minLength: 1,
});

async function add(
  conversationId: ConversationId,
  fields: { name: string; url: string }
) {
  const { ownerId, workspaceId } = await requireChat(conversationId);

  const { id: added } = await addConnector(
    { id: ownerId },
    workspaceId,
    fields
  );

  return summary(ownerId, added);
}

async function change(
  conversationId: ConversationId,
  connector: number,
  fields: { enabled?: boolean; name?: string }
) {
  const ownerId = await requireOwner(conversationId);

  await updateConnector({ id: ownerId }, connector, fields);

  return summary(ownerId, connector);
}

async function remove(conversationId: ConversationId, connector: number) {
  const ownerId = await requireOwner(conversationId);

  const removed = await summary(ownerId, connector);

  await deleteConnector({ id: ownerId }, connector);

  return removed;
}

async function requested(
  api: ToolExecutionApi,
  context: Context,
  connector: number
) {
  return once(
    api,
    'connector',
    context,
    async () =>
      (await find(await requireOwner(api.conversationId), connector)) ?? null
  );
}

async function attempt(
  run: () => Promise<ConnectorSummary>,
  done: (connector: ConnectorSummary) => string
) {
  try {
    const connector = await run();

    return {
      details: { connector },
      output: text(`${done(connector)}\n${line(connector)}`),
    };
  } catch (error) {
    return failure(errorMessage(error));
  }
}

const connectorList = readTool({
  name: 'connector_list',
  parameters: obj({}),
  execute: async (_, api) => {
    const connectors = await summaries(await requireOwner(api.conversationId));

    return {
      details: { count: connectors.length, connectors },
      output: listing(connectors, {
        empty: 'The user has no connectors.',
        line,
      }),
    };
  },
});

const connectorAdd = waitingTool({
  name: 'connector_add',
  parameters: obj({
    name,
    url: str({ description: 'The MCP server URL.', minLength: 1 }),
  }),
  execute: async (args, api, context) => {
    try {
      await checkConnector(
        { id: await requireOwner(api.conversationId) },
        args
      );
    } catch (error) {
      return failure(errorMessage(error));
    }

    return whenApproved(
      requestApproval(api, context, {
        action: `Add the “${args.name}” connector`,
        summary: [args.url, 'Lab will be able to use its tools in your chats.'],
      }),
      'The user declined to add it.',
      () =>
        attempt(
          () =>
            once(api, 'added', context, () => add(api.conversationId, args)),
          () => 'Added the connector.'
        )
    );
  },
});

const connectorUpdate = waitingTool({
  name: 'connector_update',
  parameters: obj({
    enabled: opt(bool({ description: 'Whether its tools are available.' })),
    id,
    name: opt(name),
  }),
  execute: async ({ id: connector, ...fields }, api, context) => {
    if (fields.enabled === undefined && fields.name === undefined) {
      return failure('Pass a name or whether it is enabled.');
    }

    const update = () => change(api.conversationId, connector, fields);

    if (fields.enabled !== true) {
      return attempt(update, () => 'Updated the connector.');
    }

    const current = await requested(api, context, connector);

    if (!current) {
      return failure(missing);
    }

    return whenApproved(
      requestApproval(api, context, {
        action: `Turn on the “${current.name}” connector`,
        summary: [
          current.host,
          fields.name === undefined ? '' : `Name: ${fields.name}`,
          'Lab will be able to use its tools in your chats.',
        ].filter(Boolean),
      }),
      'The user declined to turn it on.',
      () => attempt(update, () => 'Updated the connector.')
    );
  },
});

const connectorRemove = waitingTool({
  name: 'connector_remove',
  parameters: obj({ id }),
  execute: async (args, api, context) => {
    const current = await requested(api, context, args.id);

    if (!current) {
      return failure(missing);
    }

    return whenApproved(
      requestApproval(api, context, {
        action: `Remove the “${current.name}” connector`,
        summary: [current.host, 'Lab will no longer be able to use its tools.'],
      }),
      'The user declined to remove it.',
      () =>
        attempt(
          () =>
            once(api, 'removed', context, () =>
              remove(api.conversationId, args.id)
            ),
          () => 'Removed the connector.'
        )
    );
  },
});

export const connectorSettings = defineExtension({
  name: 'lab.connectors',
  tools: [connectorAdd, connectorList, connectorRemove, connectorUpdate],
});
