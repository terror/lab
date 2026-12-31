import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { expect, spyOn, test } from 'bun:test';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';

import { type Caller, readOnlyTool } from './tool';

const caller: Caller = {
  agent: 'foo',
  changes: false,
  control: false,
  user: {
    createdAt: new Date(0),
    email: 'foo@example.com',
    emailVerified: true,
    id: 'foo',
    name: 'foo',
    updatedAt: new Date(0),
  },
};

test('a tool says what failed only when the message is meant for people', async () => {
  const logged = spyOn(console, 'error').mockImplementation(() => undefined);

  const errors = {
    expected: new HTTPException(404, { message: 'foo' }),
    unexpected: new Error('bar'),
  };

  const server = new McpServer({ name: 'foo', version: '1.0.0' });

  readOnlyTool({
    description: 'foo',
    input: z.object({ error: z.enum(['expected', 'unexpected']) }),
    name: 'bar',
    run: async (_, { error }) => {
      throw errors[error];
    },
  })(server, caller);

  const client = new Client({ name: 'foo', version: '1.0.0' });

  const [near, far] = InMemoryTransport.createLinkedPair();

  await Promise.all([server.connect(far), client.connect(near)]);

  const answer = (error: string) =>
    client.callTool({ arguments: { error }, name: 'bar' });

  expect([
    await answer('expected'),
    await answer('unexpected'),
    logged.mock.calls.length,
  ]).toEqual([
    { content: [{ text: 'foo', type: 'text' }], isError: true },
    {
      content: [{ text: 'Couldn’t finish that. Try again.', type: 'text' }],
      isError: true,
    },
    1,
  ]);
});
