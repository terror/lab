import { defineExtension } from '@earendil-works/pi-durable';

import { agentTool } from '../actions/agent-tool';
import {
  connectorAdd,
  connectorList,
  connectorRemove,
  connectorUpdate,
  requireConnector,
} from './actions';
import { checkUrl } from './service';

const adding = agentTool(connectorAdd, {
  before: async ({ ownerId }, { name, url }) => {
    await checkUrl(ownerId, url);

    return {
      approval: {
        request: {
          action: `Add the “${name}” connector`,
          summary: [url, 'Lab will be able to use its tools in your chats.'],
        },
        when: 'always',
      },
    };
  },
  declined: 'The user declined to add it.',
});

const changing = agentTool(connectorUpdate, {
  before: async ({ ownerId }, { enabled, id, name }) => {
    if (enabled !== true) {
      return {};
    }

    const connector = await requireConnector(ownerId, id);

    return {
      approval: {
        request: {
          action: `Turn on the “${connector.name}” connector`,
          summary: [
            connector.host,
            name === undefined ? '' : `Name: ${name}`,
            'Lab will be able to use its tools in your chats.',
          ].filter(Boolean),
        },
        when: 'always',
      },
    };
  },
  declined: 'The user declined to turn it on.',
});

const removing = agentTool(connectorRemove, {
  before: async ({ ownerId }, { id }) => {
    const { host, name } = await requireConnector(ownerId, id);

    return {
      approval: {
        request: {
          action: `Remove the “${name}” connector`,
          summary: [host, 'Lab will no longer be able to use its tools.'],
        },
        when: 'always',
      },
    };
  },
  declined: 'The user declined to remove it.',
});

export const connectorSettings = defineExtension({
  name: 'lab.connectors',
  tools: [adding, agentTool(connectorList), removing, changing],
});
