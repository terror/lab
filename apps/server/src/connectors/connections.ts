import type { Context } from '@earendil-works/chord/context';
import type { ToolExecutionApi } from '@earendil-works/pi-durable';
import { schema } from '@lab/db';
import {
  type Connector,
  connectorsExtension,
  errorMessage,
  installExtension,
  toolChoice,
} from '@lab/harness';
import { assertNever } from '@lab/protocol/assert';
import type { ToolChoice } from '@lab/protocol/connectors';
import type { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { eq } from 'drizzle-orm';

import { db } from '../core/db';
import { policy } from '../core/policy';
import { registry } from '../core/registry';
import { report } from '../core/report';
import { every } from '../core/turns';
import { inScript } from '../transcript/attended';
import { connectorFetch, connectorKey, renewalAuth } from './auth';
import {
  connectorClient,
  dropped,
  listTools,
  opened,
  resultText,
  signInRefused,
  withoutListening,
} from './client';
import { connectorSlug, connectorsExtensionName } from './names';
import { keepPictures, lookAt } from './pictures';
import { connectorService } from './services';

type Row = typeof schema.connector.$inferSelect;

export type ConnectorState =
  | {
      kind: 'connected';
      tools: {
        choice: ToolChoice;
        description: string;
        name: string;
        readOnly: boolean;
      }[];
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

const FIRST_RETRY_MS = 20_000;

const RETRY_MS = 5 * 60_000;

const ERROR_LENGTH = 300;

const CALL_TIMEOUT = 5 * 60_000;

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

function usable(connector: Connector) {
  return connector.tools.some((tool) => toolChoice(connector, tool) !== 'off');
}

function syncOwner(ownerId: string) {
  const connected = [...entries]
    .toSorted(([left], [right]) => left - right)
    .flatMap(([, entry]) =>
      entry.ownerId === ownerId &&
      entry.kind === 'connected' &&
      usable(entry.connector)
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

    await reconnect(id, entry.ownerId, entry);

    const next = await connection(id);

    if (!next) {
      throw error;
    }

    return run(next.client);
  }
}

async function connect({
  id,
  name,
  ownerId,
  slug,
  toolChoices,
  trustReadOnly,
  url,
}: Row): Promise<Entry> {
  const client = connectorClient();

  const authProvider = renewalAuth({ id, url });

  const key = await connectorKey(id);

  try {
    if (!key && connectorService(url) && !(await authProvider.tokens())) {
      return { kind: 'signedOut', ownerId };
    }

    const transport = new StreamableHTTPClientTransport(new URL(url), {
      ...(key
        ? { requestInit: { headers: { authorization: `Bearer ${key}` } } }
        : { authProvider }),
      fetch: withoutListening(await connectorFetch({ id, ownerId })),
    });

    await opened(client, transport);

    const tools = await listTools(client);

    return {
      client,
      connector: {
        call: async (
          tool: string,
          args: Record<string, unknown>,
          api: ToolExecutionApi,
          context: Context
        ) => {
          const result = (await callTool(
            id,
            tool,
            args,
            context.abortSignal
          )) as CallToolResult;

          const isError = result.isError === true;

          if (isError || inScript(api)) {
            return { isError, text: resultText(result) };
          }

          const { content, images } = await keepPictures(
            ownerId,
            tool,
            result.content
          );

          return { images, isError, text: resultText({ ...result, content }) };
        },
        choices: toolChoices,
        id,
        look: lookAt,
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

    if (signInRefused(error)) {
      const tokens = key ? undefined : await authProvider.tokens();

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
        choices: row.toolChoices,
        name: row.name,
        slug: connectorSlug(row),
        trustReadOnly: row.trustReadOnly,
      };

      syncOwner(ownerId);
    }
  });
}

function reconnect(id: number, ownerId: string, entry: Entry | undefined) {
  return locked(id, async () => {
    if (entries.get(id) === entry) {
      await replace(id, ownerId);
    }
  });
}

export async function retryConnectors() {
  const rows = await db.select().from(schema.connector);

  await Promise.all(
    rows.map(async ({ id, ownerId }) => {
      const entry = entries.get(id);

      if (!entry || retried.has(entry.kind)) {
        await reconnect(id, ownerId, entry).catch(report);
      }
    })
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
        tools: entry.connector.tools.map((tool) => ({
          choice: toolChoice(entry.connector, tool),
          description: tool.description,
          name: tool.name,
          readOnly: tool.readOnly,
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
  const connected = retryConnectors().catch(report);

  const stop = every(RETRY_MS, retryConnectors);

  const soon = setTimeout(() => {
    void retryConnectors().catch(report);
  }, FIRST_RETRY_MS);

  await Promise.race([connected, Bun.sleep(limit)]);

  return () => {
    clearTimeout(soon);

    return stop();
  };
}
