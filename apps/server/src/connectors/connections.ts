import { schema } from '@lab/db';
import {
  type Connector,
  type ConnectorTool,
  connectorsExtension,
  errorMessage,
  installExtension,
} from '@lab/harness';
import { UnauthorizedError } from '@modelcontextprotocol/sdk/client/auth.js';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import {
  StreamableHTTPClientTransport,
  StreamableHTTPError,
} from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { eq } from 'drizzle-orm';

import { assertNever } from '../assert';
import { db } from '../core/db';
import { policy } from '../core/policy';
import { registry } from '../core/registry';
import { report } from '../core/report';
import { connectorAuth, connectorFetch } from './auth';

type Row = typeof schema.connector.$inferSelect;

export type ConnectorState =
  | {
      kind: 'connected';
      tools: { description: string; name: string; readOnly: boolean }[];
    }
  | { kind: 'connecting' }
  | { kind: 'error'; message: string }
  | { kind: 'off' }
  | { kind: 'unauthorized' };

type Entry = { ownerId: string } & (
  | { client: Client; connector: Connector; kind: 'connected' }
  | { kind: 'error'; message: string }
  | { kind: 'off' }
  | { kind: 'refreshFailed' }
  | { kind: 'signedOut' }
);

const retried = new Set<Entry['kind']>(['error', 'refreshFailed']);

const RETRY_MS = 5 * 60_000;

const ERROR_LENGTH = 300;

const TIMEOUT = 15_000;

const CALL_TIMEOUT = 5 * 60_000;

const TOOL_PAGES = 20;

const entries = new Map<number, Entry>();

const queues = new Map<number, Promise<void>>();

async function locked(id: number, task: () => Promise<void>) {
  const next = (queues.get(id) ?? Promise.resolve()).then(task);

  const settled = next.catch(() => undefined);

  queues.set(id, settled);

  try {
    await next;
  } finally {
    if (queues.get(id) === settled) {
      queues.delete(id);
    }
  }
}

export function nameSlug(name: string) {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 24);
}

export function connectorSlug({ name, slug }: Pick<Row, 'name' | 'slug'>) {
  return slug ?? (nameSlug(name) || 'connector');
}

function resultText({ content, structuredContent }: CallToolResult) {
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

async function listTools(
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

export function connectorsExtensionName(ownerId: string) {
  return `connectors-${ownerId}`;
}

function syncOwner(ownerId: string) {
  const connected = [...entries.values()].flatMap((entry) =>
    entry.ownerId === ownerId && entry.kind === 'connected'
      ? [entry.connector]
      : []
  );

  const name = connectorsExtensionName(ownerId);

  if (connected.length > 0) {
    installExtension(registry, connectorsExtension(name, connected));
  } else {
    registry.uninstall({ name });
  }
}

async function disconnect(id: number) {
  const entry = entries.get(id);

  entries.delete(id);

  if (entry?.kind === 'connected') {
    await entry.client.close().catch(() => undefined);
  }

  return entry?.ownerId;
}

const rejections = new Set<number | undefined>([400, 401, 404]);

function dropped(error: unknown) {
  return (
    error instanceof UnauthorizedError ||
    (error instanceof StreamableHTTPError && rejections.has(error.code))
  );
}

async function connection(id: number) {
  await queues.get(id);

  const entry = entries.get(id);

  return entry?.kind === 'connected' ? entry : undefined;
}

async function callTool(
  id: number,
  tool: string,
  args: Record<string, unknown>,
  signal: AbortSignal | undefined
) {
  const run = (client: Client) =>
    client.callTool({ arguments: args, name: tool }, undefined, {
      signal,
      timeout: CALL_TIMEOUT,
    });

  const entry = await connection(id);

  if (!entry) {
    throw new Error('This connector isn’t connected');
  }

  try {
    return await run(entry.client);
  } catch (error) {
    if (!dropped(error)) {
      throw error;
    }

    await reconnect(id, entry);

    const next = await connection(id);

    if (!next) {
      throw error;
    }

    return run(next.client);
  }
}

async function opened(
  client: Client,
  transport: StreamableHTTPClientTransport
) {
  const late = async () => {
    await Bun.sleep(TIMEOUT);

    throw new Error('The server took too long to answer');
  };

  await Promise.race([client.connect(transport, { timeout: TIMEOUT }), late()]);
}

async function connect({
  id,
  name,
  ownerId,
  slug,
  trustReadOnly,
  url,
}: Row): Promise<Entry> {
  const client = new Client({ name: 'Lab', version: '1.0.0' });

  try {
    const transport = new StreamableHTTPClientTransport(new URL(url), {
      authProvider: connectorAuth(id),
      fetch: await connectorFetch({ id, ownerId }),
    });

    await opened(client, transport);

    const tools = await listTools(client);

    return {
      client,
      connector: {
        call: async (
          tool: string,
          args: Record<string, unknown>,
          signal: AbortSignal | undefined
        ) => {
          const result = (await callTool(
            id,
            tool,
            args,
            signal
          )) as CallToolResult;

          return {
            isError: result.isError === true,
            text: resultText(result),
          };
        },
        name,
        slug: connectorSlug({ name, slug }),
        tools,
        trustReadOnly,
      },
      kind: 'connected',
      ownerId,
    };
  } catch (error) {
    await client.close().catch(() => undefined);

    if (error instanceof UnauthorizedError) {
      const tokens = await connectorAuth(id).tokens();

      return {
        kind: tokens?.refresh_token ? 'refreshFailed' : 'signedOut',
        ownerId,
      };
    }

    return {
      kind: 'error',
      message: errorMessage(error).slice(0, ERROR_LENGTH),
      ownerId,
    };
  }
}

async function stored(id: number) {
  const [row] = await db
    .select()
    .from(schema.connector)
    .where(eq(schema.connector.id, id));

  return row;
}

async function replace(id: number, ownerId: string) {
  await disconnect(id);

  try {
    const row = await stored(id);

    if (row) {
      const active = row.enabled && (await policy(ownerId)).active;

      entries.set(id, active ? await connect(row) : { kind: 'off', ownerId });
    }
  } catch (error) {
    entries.set(id, { kind: 'error', message: 'Couldn’t connect', ownerId });

    throw error;
  } finally {
    syncOwner(ownerId);
  }
}

export function refreshConnector({ id, ownerId }: Pick<Row, 'id' | 'ownerId'>) {
  return locked(id, () => replace(id, ownerId));
}

export function relabelConnector({ id, ownerId }: Pick<Row, 'id' | 'ownerId'>) {
  return locked(id, async () => {
    const row = await stored(id);

    const entry = entries.get(id);

    if (row && entry?.kind === 'connected') {
      entry.connector = {
        ...entry.connector,
        name: row.name,
        slug: connectorSlug(row),
        trustReadOnly: row.trustReadOnly,
      };

      syncOwner(ownerId);
    }
  });
}

function reconnect(id: number, entry: Entry) {
  return locked(id, async () => {
    if (entries.get(id) === entry) {
      await replace(id, entry.ownerId);
    }
  });
}

export async function retryConnectors() {
  await Promise.all(
    [...entries].flatMap(([id, entry]) =>
      retried.has(entry.kind) ? [reconnect(id, entry)] : []
    )
  );
}

export function removeConnector(id: number) {
  return locked(id, async () => {
    const ownerId = await disconnect(id);

    if (ownerId) {
      syncOwner(ownerId);
    }
  });
}

export function connectorState(id: number): ConnectorState {
  const entry = entries.get(id);

  if (entry === undefined) {
    return { kind: 'connecting' };
  }

  switch (entry.kind) {
    case 'connected':
      return {
        kind: 'connected',
        tools: entry.connector.tools.map(({ description, name, readOnly }) => ({
          description,
          name,
          readOnly,
        })),
      };
    case 'error':
      return { kind: 'error', message: entry.message };
    case 'off':
      return { kind: 'off' };
    case 'refreshFailed':
    case 'signedOut':
      return { kind: 'unauthorized' };
    default:
      return assertNever(entry);
  }
}

export async function startConnectors(limit: number) {
  const rows = await db.select().from(schema.connector);

  setInterval(() => void retryConnectors().catch(report), RETRY_MS);

  await Promise.race([
    Promise.all(rows.map((row) => refreshConnector(row).catch(report))),
    Bun.sleep(limit),
  ]);
}
