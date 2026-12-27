import { schema } from '@lab/db';
import { errorMessage } from '@lab/harness';
import { and, asc, eq } from 'drizzle-orm';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';

import { checkPublicUrl } from '../core/addresses';
import { db } from '../core/db';
import { policy } from '../core/policy';
import { found } from '../http/found';
import { plainText } from '../http/validator';
import { CONNECTOR_NAME_LENGTH } from '../lengths';
import {
  connectorSlug,
  connectorState,
  nameSlug,
  refreshConnector,
  relabelConnector,
  removeConnector,
} from './connections';

const table = schema.connector;

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

export const connectorFields = z.object({
  name: plainText.trim().min(1).max(CONNECTOR_NAME_LENGTH),
  url: z.url({
    error: 'Enter a full URL, like https://example.com/mcp',
    protocol: /^https?$/,
  }),
});

export async function listConnectors(ownerId: string) {
  const rows = await db
    .select()
    .from(table)
    .where(eq(table.ownerId, ownerId))
    .orderBy(asc(table.createdAt));

  return {
    connectors: rows.map(({ enabled, id, name, trustReadOnly, url }) => {
      const state = connectorState(id);

      return {
        enabled,
        error: state.kind === 'error' ? state.message : null,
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
  await tx
    .select({ id: schema.user.id })
    .from(schema.user)
    .where(eq(schema.user.id, ownerId))
    .for('update');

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

export async function checkConnector(
  owner: Owner,
  input: { name: string; url: string }
) {
  const fields = valid(connectorFields, input);

  await checkUrl(owner, fields.url);

  return fields;
}

export async function addConnector(
  owner: Owner,
  input: { name: string; url: string }
) {
  const { name, url } = await checkConnector(owner, input);

  const [connector] = await db.transaction(async (tx) => {
    const { others } = await claimName(tx, owner.id, name);

    const [created] = await tx
      .insert(table)
      .values({ name, ownerId: owner.id, url })
      .returning({ id: table.id });

    const { id } = found(created, 'Connector not found');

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

export async function trustConnector(
  owner: Owner,
  id: number,
  trustReadOnly: boolean
) {
  const [connector] = await db
    .update(table)
    .set({ trustReadOnly })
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
