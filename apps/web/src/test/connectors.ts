import type { Connector, ConnectorTool } from '@/lib/data/connectors';

export const connectorTools: ConnectorTool[] = [
  { choice: 'ask', description: 'baz', name: 'bar', readOnly: true },
  { choice: 'ask', description: 'qux', name: 'quux', readOnly: false },
];

export const connector: Connector = {
  enabled: true,
  hasKey: false,
  id: 1,
  name: 'foo',
  state: { kind: 'connected', tools: connectorTools },
  trustReadOnly: false,
  url: 'https://foo.com/mcp',
};
