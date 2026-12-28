import { templates } from '@lab/harness';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import { Hono } from 'hono';

import { type User, requireUser } from '../account/auth';
import { env } from '../env';
import { BODY_BYTES, limitBody } from '../http/validator';
import { createKey, deleteKey, requireKey, savedKey } from './keys';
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
  .get('/key', requireUser, async (c) =>
    c.json({ key: await savedKey(c.get('user').id) })
  )
  .post('/key', requireUser, async (c) =>
    c.json({ key: await createKey(c.get('user').id) }, 201)
  )
  .delete('/key', requireUser, async (c) => {
    await deleteKey(c.get('user').id);

    return c.json({ key: null });
  })
  .post('/', requireKey, limitBody(BODY_BYTES), (c) =>
    respond(c.get('user'), c.req.raw)
  )
  .all('/', (c) => c.body(null, 405, { allow: 'POST' }));

export default mcp;
