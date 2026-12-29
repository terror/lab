export const connector = {
  enabled: true,
  error: null,
  hasKey: false,
  id: 1,
  name: 'foo',
  status: 'connected',
  tools: [
    { choice: 'ask', description: 'baz', name: 'bar', readOnly: true },
    { choice: 'ask', description: 'qux', name: 'quux', readOnly: false },
  ],
  trustReadOnly: false,
  url: 'https://foo.com/mcp',
};
