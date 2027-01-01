import { defineExtension } from '@earendil-works/pi-durable';

import { chatTool } from '../actions/agent-tool';
import {
  connectorAdd,
  connectorList,
  connectorRemove,
  connectorUpdate,
} from './actions';

export const connectorSettings = defineExtension({
  name: 'lab.connectors',
  tools: [
    chatTool(connectorAdd),
    chatTool(connectorList),
    chatTool(connectorRemove),
    chatTool(connectorUpdate),
  ],
});
