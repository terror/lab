import { schema } from '@lab/db';
import { errorMessage } from '@lab/harness';
import {
  type SavedToolChoice,
  TOOL_CHOICES,
  type ToolChoice,
} from '@lab/protocol/connectors';
import {
  CONNECTOR_KEY_LENGTH,
  CONNECTOR_NAME_LENGTH,
} from '@lab/protocol/lengths';
import { and, asc, eq, sql } from 'drizzle-orm';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';

import { checkPublicUrl } from '../core/addresses';
import { type Transaction, db, lockOwner } from '../core/db';
import { policy } from '../core/policy';
import { found } from '../http/found';
import { plainText } from '../http/validator';
import { saveKey, sealedKey } from './auth';
import {
  connectorState,
  refreshConnector,
  relabelConnector,
  removeConnector,
} from './connections';
import { connectorSlug, nameSlug } from './names';

const table = schema.connector;

const authTable = schema.connectorAuth;

export const connectorKeyField = z
  .string()
  .trim()
  .min(1)
  .max(CONNECTOR_KEY_LENGTH)
  .regex(/^[!-~]+$/, 'API keys can’t have spaces or special characters');

export const connectorFields = z.object({
  apiKey: connectorKeyField.optional(),
  name: plainText.trim().min(1).max(CONNECTOR_NAME_LENGTH),
  url: z.url({
    error: 'Enter a full URL, like https://example.com/mcp',
    protocol: /^https?$/,
  }),
});

export async function listConnectors(ownerId: string) {
  const rows = await db
    .select({ auth: authTable.state, connector: table })
    .from(table)
    .leftJoin(authTable, eq(authTable.connectorId, table.id))
    .where(eq(table.ownerId, ownerId))
    .orderBy(asc(table.createdAt));

  return {
    connectors: rows.map(({ auth, connector }) => {
      const { enabled, id, name, trustReadOnly, url } = connector;

      const state = connectorState(id);

      return {
        enabled,
        error: state.kind === 'error' ? state.message : null,
        hasKey: sealedKey(id, auth) !== undefined,
        id,
        name,
        status: state.kind,
        tools: state.kind === 'connected' ? state.tools : [],
        trustReadOnly,
        url,
      };
    }),
  };
}

function comparable(name: string) {
  const folded = name.normalize('NFKC').toLowerCase();

  return folded.replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim() || folded;
}

type Named = Pick<typeof table.$inferSelect, 'id' | 'name' | 'slug'>;

function freeSlug(slug: string, id: number, others: Named[]): string {
  return others.some((other) => connectorSlug(other) === slug)
    ? freeSlug(`${slug}_${id}`, id, others)
    : slug;
}

function newSlug(name: string, id: number, others: Named[]) {
  return freeSlug(nameSlug(name) || `connector_${id}`, id, others);
}

async function claimName(
  tx: Transaction,
  ownerId: string,
  name: string,
  id?: number
) {
  await lockOwner(tx, ownerId);

  const rows = await tx
    .select({ id: table.id, name: table.name, slug: table.slug })
    .from(table)
    .where(eq(table.ownerId, ownerId));

  const others = rows.filter((row) => row.id !== id);

  if (others.some((row) => comparable(row.name) === comparable(name))) {
    throw new HTTPException(409, {
      message: 'A connector with that name already exists',
    });
  }

  return { current: rows.find((row) => row.id === id), others };
}

async function renamed(
  tx: Transaction,
  ownerId: string,
  id: number,
  name: string
) {
  const { current, others } = await claimName(tx, ownerId, name, id);

  const slug =
    current && nameSlug(current.name) === nameSlug(name)
      ? connectorSlug(current)
      : newSlug(name, id, others);

  return { name, slug };
}

type Owner = { id: string };

async function checkUrl(owner: Owner, url: string) {
  if ((await policy(owner.id)).privateNetwork) {
    return;
  }

  try {
    await checkPublicUrl(new URL(url));
  } catch (error) {
    throw new HTTPException(400, { message: errorMessage(error) });
  }
}

export async function existing(ownerId: string, id: number) {
  const [connector] = await db
    .select()
    .from(table)
    .where(and(eq(table.id, id), eq(table.ownerId, ownerId)));

  return found(connector, 'Connector not found');
}

function valid<T>(shape: z.ZodType<T>, value: unknown) {
  const result = shape.safeParse(value);

  if (!result.success) {
    throw new HTTPException(400, { message: z.prettifyError(result.error) });
  }

  return result.data;
}

export const connectorChange = connectorFields
  .pick({ name: true })
  .partial()
  .extend({ enabled: z.boolean().optional() })
  .refine(
    ({ enabled, name }) => enabled !== undefined || name !== undefined,
    'Nothing to change'
  );

type ConnectorInput = { apiKey?: string; name: string; url: string };

export async function checkConnector(owner: Owner, input: ConnectorInput) {
  const fields = valid(connectorFields, input);

  await checkUrl(owner, fields.url);

  return fields;
}

export async function addConnector(owner: Owner, input: ConnectorInput) {
  const { apiKey, name, url } = await checkConnector(owner, input);

  const [connector] = await db.transaction(async (tx) => {
    const { others } = await claimName(tx, owner.id, name);

    const [created] = await tx
      .insert(table)
      .values({ name, ownerId: owner.id, url })
      .returning({ id: table.id });

    const { id } = found(created, 'Connector not found');

    if (apiKey) {
      await saveKey(id, apiKey, tx);
    }

    return tx
      .update(table)
      .set({ slug: newSlug(name, id, others) })
      .where(eq(table.id, id))
      .returning();
  });

  const row = found(connector, 'Connector not found');

  await refreshConnector(row);

  return row;
}

export async function updateConnector(
  owner: Owner,
  id: number,
  input: { enabled?: boolean; name?: string }
) {
  const update = valid(connectorChange, input);

  await existing(owner.id, id);

  const [connector] = await db.transaction(async (tx) => {
    const rename =
      update.name === undefined
        ? {}
        : await renamed(tx, owner.id, id, update.name);

    return tx
      .update(table)
      .set({ ...update, ...rename })
      .where(and(eq(table.id, id), eq(table.ownerId, owner.id)))
      .returning();
  });

  const row = found(connector, 'Connector not found');

  if (update.enabled === undefined) {
    await relabelConnector(row);
  } else {
    await refreshConnector(row);
  }
}

export async function changeConnectorKey(
  owner: Owner,
  id: number,
  apiKey: string
) {
  const connector = await existing(owner.id, id);

  await saveKey(id, apiKey);

  await refreshConnector(connector);
}

export const toolChange = z.object({
  choices: z.record(z.string(), z.enum(TOOL_CHOICES)),
  trustReadOnly: z.boolean().optional(),
});

function savedChoices(id: number, choices: Record<string, ToolChoice>) {
  const state = connectorState(id);

  const tools = new Map(
    state.kind === 'connected'
      ? state.tools.map(({ name, readOnly }) => [name, readOnly])
      : []
  );

  return Object.fromEntries(
    Object.entries(choices).map(([name, choice]): [string, SavedToolChoice] => {
      found(tools.has(name), 'Tool not found');

      return [
        name,
        choice === 'allow' && tools.get(name) ? 'allowReads' : choice,
      ];
    })
  );
}

export async function chooseTools(
  owner: Owner,
  id: number,
  { choices, trustReadOnly }: z.infer<typeof toolChange>
) {
  await existing(owner.id, id);

  const saved = JSON.stringify(savedChoices(id, choices));

  const [connector] = await db
    .update(table)
    .set({
      toolChoices: sql`${table.toolChoices} || ${saved}::text::jsonb`,
      trustReadOnly,
    })
    .where(and(eq(table.id, id), eq(table.ownerId, owner.id)))
    .returning();

  await relabelConnector(found(connector, 'Connector not found'));
}

export async function deleteConnector(owner: Owner, id: number) {
  await existing(owner.id, id);

  await db
    .delete(table)
    .where(and(eq(table.id, id), eq(table.ownerId, owner.id)));

  await removeConnector(id);
}
