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
  type Approval,
  errorMessage,
  failure,
  readTool,
  listing,
  once,
  requestApproval,
  text,
  waitingTool,
} from '@lab/harness';

import { requireOwner } from '../core/records';
import { found } from '../http/found';
import { CONNECTOR_NAME_LENGTH } from '../lengths';
import {
  addConnector,
  checkConnector,
  deleteConnector,
  listConnectors,
  updateConnector,
} from './service';

const missing = 'Connector not found';

type ConnectorSummary = Awaited<ReturnType<typeof summaries>>[number];

async function summaries(ownerId: string) {
  return (await listConnectors(ownerId)).connectors.map(
    ({ tools, url, ...connector }) => ({
      ...connector,
      host: new URL(url).host,
      tools: tools.length,
    })
  );
}

async function find(ownerId: string, id: number) {
  return (await summaries(ownerId)).find((connector) => connector.id === id);
}

async function summary(ownerId: string, id: number) {
  return found(await find(ownerId, id), missing);
}

const states: Record<
  ConnectorSummary['status'],
  (connector: ConnectorSummary) => string
> = {
  connected: ({ tools }) => `connected, ${tools} tools`,
  connecting: () => 'connecting',
  error: ({ error }) => `failed to connect: ${error ?? 'unknown error'}`,
  off: () => 'turned off',
  unauthorized: () => 'needs the user to sign in from Settings → Connectors',
};

function line(connector: ConnectorSummary) {
  return `- [${connector.id}] ${connector.name} (${connector.host}): ${states[connector.status](connector)}`;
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
  const ownerId = await requireOwner(conversationId);

  return summary(ownerId, (await addConnector({ id: ownerId }, fields)).id);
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
  done: (connector: ConnectorSummary) => string,
  details: { approval?: Approval } = {}
) {
  try {
    const connector = await run();

    return {
      details: { ...details, connector },
      output: text(`${done(connector)}\n${line(connector)}`),
    };
  } catch (error) {
    return failure(errorMessage(error), details);
  }
}

const connectorList = readTool({
  name: 'connector_list',
  description:
    "List the user's connectors: remote MCP servers whose tools you can find with tool_search.",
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
  description:
    'Add a connector: a remote MCP server, by its URL, whose tools you can then find with tool_search. The user approves it first.',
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

    const { approval, approved } = await requestApproval(api, context, {
      action: `Add the “${args.name}” connector`,
      summary: [args.url, 'Lab will be able to use its tools in your chats.'],
    });

    if (!approved) {
      return {
        details: { approval },
        output: text('The user declined to add it.'),
      };
    }

    return attempt(
      () => once(api, 'added', context, () => add(api.conversationId, args)),
      () => 'Added the connector.',
      { approval }
    );
  },
});

const connectorUpdate = waitingTool({
  name: 'connector_update',
  description:
    'Rename a connector or turn it on or off. Only the fields you pass change. The user approves turning one on.',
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

    const { approval, approved } = await requestApproval(api, context, {
      action: `Turn on the “${current.name}” connector`,
      summary: [
        current.host,
        fields.name === undefined ? '' : `Name: ${fields.name}`,
        'Lab will be able to use its tools in your chats.',
      ].filter(Boolean),
    });

    if (!approved) {
      return {
        details: { approval },
        output: text('The user declined to turn it on.'),
      };
    }

    return attempt(update, () => 'Updated the connector.', { approval });
  },
});

const connectorRemove = waitingTool({
  name: 'connector_remove',
  description: 'Remove a connector. The user approves it first.',
  parameters: obj({ id }),
  execute: async (args, api, context) => {
    const current = await requested(api, context, args.id);

    if (!current) {
      return failure(missing);
    }

    const { approval, approved } = await requestApproval(api, context, {
      action: `Remove the “${current.name}” connector`,
      summary: [current.host, 'Lab will no longer be able to use its tools.'],
    });

    if (!approved) {
      return {
        details: { approval },
        output: text('The user declined to remove it.'),
      };
    }

    return attempt(
      () =>
        once(api, 'removed', context, () =>
          remove(api.conversationId, args.id)
        ),
      () => 'Removed the connector.',
      { approval }
    );
  },
});

export const connectorSettings = defineExtension({
  name: 'lab.connectors',
  tools: [connectorAdd, connectorList, connectorRemove, connectorUpdate],
});
