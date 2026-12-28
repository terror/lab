import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

import app from '../src/app';
import { call } from './client';

export async function connect(key: string) {
  const client = new Client({ name: 'foo', version: '1.0.0' });

  await client.connect(
    new StreamableHTTPClientTransport(
      new URL('http://localhost:3000/api/mcp'),
      {
        fetch: async (url, init) => app.request(url, init),
        requestInit: { headers: { authorization: `Bearer ${key}` } },
      }
    )
  );

  return client;
}

export async function agent(headers: Headers) {
  const { body } = await call(headers, 'POST', '/mcp/key');

  const client = await connect(body.key);

  return async (name: string, args: Record<string, unknown> = {}) => {
    const { content, isError = false } = await client.callTool({
      arguments: args,
      name,
    });

    const [{ text }] = content as [{ text: string }];

    return { isError, text };
  };
}
