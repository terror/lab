import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import { ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';

async function respond(mcp: McpServer, request: Request) {
  const transport = new WebStandardStreamableHTTPServerTransport({
    enableJsonResponse: true,
    sessionIdGenerator: undefined,
  });

  await mcp.connect(transport);

  return transport.handleRequest(request);
}

export function serve(fetch: (request: Request) => Promise<Response>) {
  const server = Bun.serve({ fetch, hostname: '127.0.0.1', port: 0 });

  return { stop: () => server.stop(true), url: `${server.url.href}mcp` };
}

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

  return respond(mcp, request);
}

export function serveMcp(tools: readonly string[] = [], waiting?: () => void) {
  return serve((request) => handleMcp(request, tools, waiting));
}

export function servePictureMcp(pictures: readonly string[]) {
  return serve((request) => {
    const mcp = new McpServer({ name: 'foo', version: '1.0.0' });

    mcp.registerTool(
      'draw',
      { annotations: { readOnlyHint: true }, description: 'bar' },
      async () => ({
        content: pictures.map((data) => ({
          data,
          mimeType: 'image/png',
          type: 'image' as const,
        })),
      })
    );

    return respond(mcp, request);
  });
}

export function serveKeyedMcp(key: string) {
  return serve(async (request) =>
    request.headers.get('authorization') === `Bearer ${key}`
      ? handleMcp(request)
      : new Response(null, { status: 401 })
  );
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

  return respond(mcp, request);
}

export function serveBrokenMcp(body: string) {
  return serve(async () => new Response(body, { status: 500 }));
}

export function servePingingMcp(pings: number, replied: () => void) {
  return serve(async (request) => {
    if (request.method === 'GET') {
      replied();

      return new Response(null, { status: 405 });
    }

    const { id, method } = z
      .object({ id: z.unknown().optional(), method: z.string().optional() })
      .parse(await request.clone().json());

    if (method === undefined) {
      replied();

      return new Promise(() => {});
    }

    if (method !== 'tools/list') {
      return handleMcp(request);
    }

    const tool = {
      inputSchema: { type: 'object' },
      name: 'foo',
      outputSchema: {
        properties: { bar: { pattern: '(', type: 'string' } },
        type: 'object',
      },
    };

    const messages = [
      ...Array.from({ length: pings }, (_, ping) => ({
        id: ping,
        method: 'ping',
      })),
      { id, result: { tools: [tool] } },
    ];

    return new Response(
      messages
        .map(
          (message) =>
            `data: ${JSON.stringify({ ...message, jsonrpc: '2.0' })}\n\n`
        )
        .join(''),
      { headers: { 'content-type': 'text/event-stream' } }
    );
  });
}

export function serveEndlessMcp() {
  return serve(endlessMcp);
}

export function serveStalledMcp(stalled: () => void) {
  return serve(async (request) => {
    if ((await request.clone().text()).includes('notifications/initialized')) {
      stalled();

      return new Promise(() => {});
    }

    return handleMcp(request);
  });
}

type Tokens = { access_token: string; refresh_token: string };

type Issued = Tokens & { client: string | null };

type Protection = {
  clients: Map<string | null, string[]>;
  codes: Map<string | null, string | null>;
  down: boolean;
  issued: Issued[];
  refusing: boolean;
  registered: () => string;
  revoked: boolean;
  slash: string;
};

async function protectedMcp(
  request: Request,
  {
    clients,
    codes,
    down,
    issued,
    refusing,
    registered,
    revoked,
    slash,
  }: Protection
) {
  const { origin, pathname, searchParams } = new URL(request.url);

  const routes: Record<string, () => Promise<Response> | Response> = {
    '/.well-known/oauth-authorization-server': () =>
      Response.json({
        authorization_endpoint: `${origin}/authorize`,
        code_challenge_methods_supported: ['S256'],
        issuer: origin,
        registration_endpoint: `${origin}/register`,
        response_types_supported: ['code'],
        scopes_supported: ['foo', 'offline_access'],
        token_endpoint: `${origin}/token`,
      }),
    '/.well-known/oauth-protected-resource/mcp': () =>
      Response.json({
        authorization_servers: [`${origin}${slash}`],
        resource: `${origin}/mcp`,
        scopes_supported: ['foo'],
      }),
    '/authorize': () => {
      const client = searchParams.get('client_id');

      const redirect = searchParams.get('redirect_uri') ?? '';

      if (!clients.get(client)?.includes(redirect)) {
        return new Response('Unknown app', { status: 400 });
      }

      const code = crypto.randomUUID();

      codes.set(code, client);

      const back = new URL(redirect);

      back.searchParams.set('code', code);
      back.searchParams.set('state', searchParams.get('state') ?? '');

      return Response.redirect(back.href);
    },
    '/register': async () => {
      const client = z
        .looseObject({ redirect_uris: z.array(z.string()) })
        .parse(await request.json());

      const id = registered();

      clients.set(id, client.redirect_uris);

      return Response.json({ ...client, client_id: id }, { status: 201 });
    },
    '/token': async () => {
      if (down) {
        return new Response(null, { status: 503 });
      }

      const body = new URLSearchParams(await request.text());

      const client = body.get('client_id');

      if (refusing || !clients.has(client)) {
        return Response.json({ error: 'invalid_client' }, { status: 400 });
      }

      const last = issued.at(-1);

      const owner =
        body.get('grant_type') === 'refresh_token'
          ? body.get('refresh_token') === last?.refresh_token && last?.client
          : codes.get(body.get('code'));

      if (owner !== client) {
        return Response.json({ error: 'invalid_grant' }, { status: 400 });
      }

      const tokens = {
        access_token: `bar-${issued.length}`,
        refresh_token: `baz-${issued.length}`,
      };

      issued.push({ ...tokens, client });

      return Response.json({ ...tokens, token_type: 'Bearer' });
    },
  };

  const route = routes[pathname];

  if (route) {
    return route();
  }

  const access = issued.at(-1)?.access_token;

  if (
    revoked ||
    !access ||
    request.headers.get('authorization') !== `Bearer ${access}`
  ) {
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
  let registrations = 0;

  const state: Protection = {
    clients: new Map([
      ['bar', ['http://localhost:3000/api/connectors/callback']],
    ]),
    codes: new Map(),
    down: false,
    issued: [],
    refusing: false,
    registered: () => {
      registrations += 1;

      return `client-${registrations}`;
    },
    revoked: false,
    slash,
  };

  return {
    expire: () => {
      const last = state.issued.at(-1);

      if (last) {
        last.access_token = '';
      }
    },
    forgetClients: () => {
      state.clients.clear();
    },
    revoke: () => {
      state.revoked = true;
    },
    setDown: (down: boolean) => {
      state.down = down;
    },
    setRefusing: (refusing: boolean) => {
      state.refusing = refusing;
    },
    ...serve((request) => protectedMcp(request, state)),
  };
}

export function serveExpiringMcp() {
  const sessions = ['foo'];

  const server = serve(async (request) => {
    const session = request.headers.get('mcp-session-id');

    if (session !== null && session !== sessions.at(-1)) {
      return new Response('Session not found', { status: 404 });
    }

    const response = await handleMcp(request);

    response.headers.set('mcp-session-id', sessions.at(-1) ?? '');

    return response;
  });

  return { ...server, expire: () => sessions.push('bar') };
}
