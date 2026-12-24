import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import { ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';

async function handleMcp(
  request: Request,
  extra: readonly string[] = [],
  waiting?: () => void
) {
  const mcp = new McpServer({ name: 'foo', version: '1.0.0' });

  if (waiting) {
    mcp.registerTool(
      'wait',
      { annotations: { readOnlyHint: true }, description: 'qux' },
      () => {
        waiting();

        return new Promise(() => {});
      }
    );
  }

  for (const name of extra) {
    mcp.registerTool(
      name,
      { annotations: { readOnlyHint: true }, description: 'baz' },
      async () => ({ content: [{ text: 'qux', type: 'text' }] })
    );
  }

  mcp.registerTool(
    'read',
    {
      annotations: { readOnlyHint: true },
      description: 'bar',
      inputSchema: { value: z.string() },
    },
    async ({ value }) => ({
      content: [{ text: `read ${value}`, type: 'text' }],
    })
  );

  mcp.registerTool(
    'write',
    { description: 'baz', inputSchema: { value: z.string() } },
    async ({ value }) => ({
      content: [{ text: `wrote ${value}`, type: 'text' }],
    })
  );

  const transport = new WebStandardStreamableHTTPServerTransport({
    enableJsonResponse: true,
    sessionIdGenerator: undefined,
  });

  await mcp.connect(transport);

  return transport.handleRequest(request);
}

export function serveMcp(tools: readonly string[] = [], waiting?: () => void) {
  const server = Bun.serve({
    fetch: (request) => handleMcp(request, tools, waiting),
    hostname: '127.0.0.1',
    port: 0,
  });

  return { stop: () => server.stop(true), url: `${server.url.href}mcp` };
}

async function endlessMcp(request: Request) {
  const mcp = new McpServer(
    { name: 'foo', version: '1.0.0' },
    { capabilities: { tools: {} } }
  );

  mcp.server.setRequestHandler(ListToolsRequestSchema, async () => ({
    nextCursor: 'bar',
    tools: [{ inputSchema: { type: 'object' }, name: 'baz' }],
  }));

  const transport = new WebStandardStreamableHTTPServerTransport({
    enableJsonResponse: true,
    sessionIdGenerator: undefined,
  });

  await mcp.connect(transport);

  return transport.handleRequest(request);
}

export function serveEndlessMcp() {
  const server = Bun.serve({
    fetch: endlessMcp,
    hostname: '127.0.0.1',
    port: 0,
  });

  return { stop: () => server.stop(true), url: `${server.url.href}mcp` };
}

type Tokens = { access_token: string; refresh_token: string };

type Protection = { down: boolean; issued: Tokens[]; slash: string };

async function protectedMcp(
  request: Request,
  { down, issued, slash }: Protection
) {
  const { origin, pathname } = new URL(request.url);

  const routes: Record<string, () => Promise<Response> | Response> = {
    '/.well-known/oauth-authorization-server': () =>
      Response.json({
        authorization_endpoint: `${origin}/authorize`,
        code_challenge_methods_supported: ['S256'],
        issuer: origin,
        registration_endpoint: `${origin}/register`,
        response_types_supported: ['code'],
        token_endpoint: `${origin}/token`,
      }),
    '/.well-known/oauth-protected-resource/mcp': () =>
      Response.json({
        authorization_servers: [`${origin}${slash}`],
        resource: `${origin}/mcp`,
      }),
    '/register': async () =>
      Response.json(
        {
          ...z.record(z.string(), z.unknown()).parse(await request.json()),
          client_id: 'foo',
        },
        { status: 201 }
      ),
    '/token': async () => {
      if (down) {
        return new Response(null, { status: 503 });
      }

      const refresh = new URLSearchParams(await request.text()).get(
        'refresh_token'
      );

      if (refresh !== null && refresh !== issued.at(-1)?.refresh_token) {
        return Response.json({ error: 'invalid_grant' }, { status: 400 });
      }

      const tokens = {
        access_token: `bar-${issued.length}`,
        refresh_token: `baz-${issued.length}`,
      };

      issued.push(tokens);

      return Response.json({ ...tokens, token_type: 'Bearer' });
    },
  };

  const route = routes[pathname];

  if (route) {
    return route();
  }

  const access = issued.at(-1)?.access_token;

  if (!access || request.headers.get('authorization') !== `Bearer ${access}`) {
    return new Response(null, {
      headers: {
        'www-authenticate': `Bearer resource_metadata="${origin}/.well-known/oauth-protected-resource/mcp"`,
      },
      status: 401,
    });
  }

  return handleMcp(request);
}

export function serveProtectedMcp(slash = '') {
  const state: Protection = { down: false, issued: [], slash };

  const server = Bun.serve({
    fetch: (request) => protectedMcp(request, state),
    hostname: '127.0.0.1',
    port: 0,
  });

  return {
    expire: () => {
      const last = state.issued.at(-1);

      if (last) {
        last.access_token = '';
      }
    },
    setDown: (down: boolean) => {
      state.down = down;
    },
    stop: () => server.stop(true),
    url: `${server.url.href}mcp`,
  };
}

export function serveExpiringMcp() {
  const sessions = ['foo'];

  const server = Bun.serve({
    fetch: async (request) => {
      const session = request.headers.get('mcp-session-id');

      if (session !== null && session !== sessions.at(-1)) {
        return new Response('Session not found', { status: 404 });
      }

      const response = await handleMcp(request);

      response.headers.set('mcp-session-id', sessions.at(-1) ?? '');

      return response;
    },
    hostname: '127.0.0.1',
    port: 0,
  });

  return {
    expire: () => sessions.push('bar'),
    stop: () => server.stop(true),
    url: `${server.url.href}mcp`,
  };
}
