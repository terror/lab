import { getBunServer } from '@hono/bun';
import { templates } from '@lab/harness';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import { Hono } from 'hono';
import { z } from 'zod';

import { requireUser } from '../account/auth';
import { env } from '../env';
import { found } from '../http/found';
import { checkRate } from '../http/limits';
import type { BunServer } from '../http/live-stream';
import { BODY_BYTES, keyParam, limitBody, validator } from '../http/validator';
import {
  allowChanges,
  disconnectAgent,
  listAgents,
  requireAgent,
} from './agents';
import type { Caller } from './tool';
import { tools } from './tools';
import { listCommands } from '../http/commands';
import { commandTools } from './command-tools';

const ANSWER_SECONDS = 60;

const permission = validator('json', z.object({ changes: z.boolean() }));

async function respond(caller: Caller, request: Request) {
  const server = new McpServer(
    { name: 'lab', version: env.RAILWAY_GIT_COMMIT_SHA },
    { instructions: templates.mcp }
  );

  const { default: app } = await import('../app');

  const taken = new Set(['chat_list']);

  for (const register of [...tools, ...commandTools(app as never, (await listCommands(app as never)).filter(({ name }) => !taken.has(name)))]) {
    register(server, caller as never);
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
      await allowChanges(
        id,
        c.req.valid('param').id,
        c.req.valid('json').changes
      ),
      'Agent not found'
    );

    return c.json({ agents: await listAgents(id) });
  })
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
  .post('/', requireAgent, limitBody(BODY_BYTES), (c) => {
    const caller = c.get('caller');

    checkRate('agents', caller.user.id);

    getBunServer<BunServer | undefined>(c)?.timeout(c.req.raw, ANSWER_SECONDS);

    return respond(caller, c.req.raw);
  })
  .all('/', (c) => c.body(null, 405, { allow: 'POST' }));

export default mcp;
