import type { ConnectorTool } from '@lab/harness';
import { assertNever } from '@lab/protocol/assert';
import { UnauthorizedError } from '@modelcontextprotocol/sdk/client/auth.js';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import {
  type StreamableHTTPClientTransport,
  StreamableHTTPError,
} from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import {
  InvalidClientError,
  UnauthorizedClientError,
} from '@modelcontextprotocol/sdk/server/auth/errors.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';

import type { Fetch } from '../core/addresses';

const TIMEOUT = 15_000;

const TOOL_LIMIT = 500;

const TOOL_PAGES = 20;

const REPLY_LIMIT = 10;

const RESUME_MS = 1_000;

export function connectorClient() {
  return new Client(
    { name: 'Lab', version: '1.0.0' },
    {
      jsonSchemaValidator: {
        getValidator: () => (input) => ({
          data: input as never,
          errorMessage: undefined,
          valid: true,
        }),
      },
    }
  );
}

export function withoutListening(fetcher: Fetch): Fetch {
  return async (url, init) => {
    const headers = new Headers(init?.headers);

    if (headers.get('accept') !== 'text/event-stream') {
      return fetcher(url, init);
    }

    if (!headers.has('last-event-id')) {
      return new Response(null, { status: 405 });
    }

    await Bun.sleep(RESUME_MS);

    return fetcher(url, init);
  };
}

function limitReplies(transport: StreamableHTTPClientTransport) {
  const send = transport.send.bind(transport);

  let replying = 0;

  transport.send = async (message, options) => {
    if (Array.isArray(message) || 'method' in message) {
      await send(message, options);
      return;
    }

    if (replying >= REPLY_LIMIT) {
      return;
    }

    replying += 1;

    try {
      await send(message, options);
    } finally {
      replying -= 1;
    }
  };
}

export function resultText({ content, structuredContent }: CallToolResult) {
  const parts = content.map((part) => {
    switch (part.type) {
      case 'audio':
      case 'image':
        return `[${part.type} content]`;
      case 'resource':
        return 'text' in part.resource ? part.resource.text : part.resource.uri;
      case 'resource_link':
        return `${part.name}: ${part.uri}`;
      case 'text':
        return part.text;
      default:
        return assertNever(part);
    }
  });

  if (parts.length === 0 && structuredContent !== undefined) {
    return JSON.stringify(structuredContent);
  }

  return parts.join('\n\n');
}

export async function listTools(
  client: Client,
  cursor?: string,
  before: readonly ConnectorTool[] = [],
  page = 1
): Promise<readonly ConnectorTool[]> {
  if (page > TOOL_PAGES) {
    throw new Error('The server lists too many tools');
  }

  const { nextCursor, tools } = await client.listTools(
    { cursor },
    { timeout: TIMEOUT }
  );

  if (before.length + tools.length > TOOL_LIMIT) {
    throw new Error('The server lists too many tools');
  }

  const listed = [
    ...before,
    ...tools.map((tool): ConnectorTool => ({
      description: tool.description ?? tool.title ?? tool.name,
      name: tool.name,
      parameters: tool.inputSchema,
      readOnly: tool.annotations?.readOnlyHint === true,
      title: tool.title ?? tool.annotations?.title ?? tool.name,
    })),
  ];

  return nextCursor === undefined
    ? listed
    : listTools(client, nextCursor, listed, page + 1);
}

export async function opened(
  client: Client,
  transport: StreamableHTTPClientTransport
) {
  const late = async () => {
    await Bun.sleep(TIMEOUT);

    throw new Error('The server took too long to answer');
  };

  limitReplies(transport);

  await Promise.race([client.connect(transport, { timeout: TIMEOUT }), late()]);
}

const rejections = new Set<number | undefined>([400, 404]);

export function signInRefused(error: unknown) {
  return (
    error instanceof UnauthorizedError ||
    error instanceof InvalidClientError ||
    error instanceof UnauthorizedClientError ||
    (error instanceof StreamableHTTPError && error.code === 401)
  );
}

export function dropped(error: unknown) {
  return (
    signInRefused(error) ||
    (error instanceof StreamableHTTPError && rejections.has(error.code))
  );
}
