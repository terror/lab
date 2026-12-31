import { getBunServer } from '@hono/bun';
import { templates } from '@lab/harness';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import { Hono } from 'hono';
import { z } from 'zod';

import { disconnectAgents } from '../account/agent-sign-in';
import { requireUser } from '../account/auth';
import { env } from '../env';
import { found } from '../http/found';
import { checkRate } from '../http/limits';
import type { BunServer } from '../http/live-stream';
import { BODY_BYTES, keyParam, limitBody, validator } from '../http/validator';
import { allowAgent, listAgents, requireAgent } from './agents';
import type { Caller } from './tool';
import { tools } from './tools';

const ANSWER_SECONDS = 60;

const permission = validator(
  'json',
  z.object({
    changes: z.boolean().optional(),
    control: z.boolean().optional(),
  })
);

async function respond(caller: Caller, request: Request) {
  const server = new McpServer(
    { name: 'lab', version: env.RAILWAY_GIT_COMMIT_SHA },
    { instructions: templates.mcp }
  );

  for (const register of tools) {
    register(server, caller);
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
  .put('/agents/:id', requireUser, keyParam, permission, async (c) => {
    const { id } = c.get('user');

    found(
      await allowAgent(id, c.req.valid('param').id, c.req.valid('json')),
      'Agent not found'
    );

    return c.json({ agents: await listAgents(id) });
  })
  .delete('/agents/:id', requireUser, keyParam, async (c) => {
    const { id } = c.get('user');

    found(
      await disconnectAgents(id, c.req.valid('param').id),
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
  .post('/', requireAgent, limitBody(BODY_BYTES), (c) => {
    const caller = c.get('caller');

    checkRate('agents', caller.user.id);

    getBunServer<BunServer | undefined>(c)?.timeout(c.req.raw, ANSWER_SECONDS);

    return respond(caller, c.req.raw);
  })
  .all('/', (c) => c.body(null, 405, { allow: 'POST' }));

export default mcp;
