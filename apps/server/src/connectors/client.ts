import type { ConnectorTool } from '@lab/harness';
import { assertNever } from '@lab/protocol/assert';
import { UnauthorizedError } from '@modelcontextprotocol/sdk/client/auth.js';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import {
  StreamableHTTPClientTransport,
  StreamableHTTPError,
} from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';

const TIMEOUT = 15_000;

const TOOL_PAGES = 20;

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
  page = 1
): Promise<ConnectorTool[]> {
  if (page > TOOL_PAGES) {
    throw new Error('The server lists too many tools');
  }

  const { nextCursor, tools } = await client.listTools(
    { cursor },
    { timeout: TIMEOUT }
  );

  const listed = tools.map((tool): ConnectorTool => ({
    description: tool.description ?? tool.title ?? tool.name,
    name: tool.name,
    parameters: tool.inputSchema,
    readOnly: tool.annotations?.readOnlyHint === true,
    title: tool.title ?? tool.annotations?.title ?? tool.name,
  }));

  return nextCursor === undefined
    ? listed
    : [...listed, ...(await listTools(client, nextCursor, page + 1))];
}

export async function opened(
  client: Client,
  transport: StreamableHTTPClientTransport
) {
  const late = async () => {
    await Bun.sleep(TIMEOUT);

    throw new Error('The server took too long to answer');
  };

  await Promise.race([client.connect(transport, { timeout: TIMEOUT }), late()]);
}

const rejections = new Set<number | undefined>([400, 401, 404]);

export function dropped(error: unknown) {
  return (
    error instanceof UnauthorizedError ||
    (error instanceof StreamableHTTPError && rejections.has(error.code))
  );
}
