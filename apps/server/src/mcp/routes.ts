import { templates } from '@lab/harness';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import { Hono } from 'hono';

import { type User, requireUser } from '../account/auth';
import { env } from '../env';
import { found } from '../http/found';
import { BODY_BYTES, keyParam, limitBody } from '../http/validator';
import { disconnectAgent, listAgents, requireAgent } from './agents';
import { tools } from './tools';

async function respond(user: User, request: Request) {
  const server = new McpServer(
    { name: 'lab', version: env.RAILWAY_GIT_COMMIT_SHA },
    { instructions: templates.mcp }
  );

  for (const register of tools) {
    register(server, user);
  }

  const transport = new WebStandardStreamableHTTPServerTransport({
    enableJsonResponse: true,
    sessionIdGenerator: undefined,
  });

  await server.connect(transport);

  return transport.handleRequest(request);
}

const mcp = new Hono()
  .get('/agents', requireUser, async (c) =>
    c.json({ agents: await listAgents(c.get('user').id) })
  )
  .delete('/agents/:id', requireUser, keyParam, async (c) => {
    const { id } = c.get('user');

    found(
      await disconnectAgent(id, c.req.valid('param').id),
      'Agent not found'
    );

    return c.json({ agents: await listAgents(id) });
  })
  .get('/connect', (c) => {
    const request = new URL(c.req.url).search.slice(1);

    return c.redirect(
      `/connect?${new URLSearchParams({ request }).toString()}`
    );
  })
  .post('/', requireAgent, limitBody(BODY_BYTES), (c) =>
    respond(c.get('user'), c.req.raw)
  )
  .all('/', (c) => c.body(null, 405, { allow: 'POST' }));

export default mcp;
