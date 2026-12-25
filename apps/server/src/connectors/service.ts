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
  refreshConnector,
  removeConnector,
} from './connections';

const table = schema.connector;

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

export const connectorFields = z.object({
  name: plainText.trim().min(1).max(CONNECTOR_NAME_LENGTH),
  url: z.url({ protocol: /^https?$/ }),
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
    .select({ id: table.id, name: table.name })
    .from(table)
    .where(eq(table.ownerId, ownerId));

  const taken = rows.some(
    (row) => row.id !== id && connectorSlug(row.name) === connectorSlug(name)
  );

  if (taken) {
    throw new HTTPException(409, {
      message: 'A connector with that name already exists',
    });
  }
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

export async function addConnector(
  owner: Owner,
  input: { name: string; url: string }
) {
  const { name, url } = valid(connectorFields, input);

  await checkUrl(owner, url);

  const [connector] = await db.transaction(async (tx) => {
    await claimName(tx, owner.id, name);

    return tx
      .insert(table)
      .values({ name, ownerId: owner.id, url })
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
    if (update.name !== undefined) {
      await claimName(tx, owner.id, update.name, id);
    }

    return tx
      .update(table)
      .set(update)
      .where(and(eq(table.id, id), eq(table.ownerId, owner.id)))
      .returning();
  });

  await refreshConnector(found(connector, 'Connector not found'));
}

export async function trustConnector(
  owner: Owner,
  id: number,
  trustReadOnly: boolean
) {
  await existing(owner.id, id);

  const [connector] = await db
    .update(table)
    .set({ trustReadOnly })
    .where(and(eq(table.id, id), eq(table.ownerId, owner.id)))
    .returning();

  await refreshConnector(found(connector, 'Connector not found'));
}

export async function deleteConnector(owner: Owner, id: number) {
  await existing(owner.id, id);

  await db
    .delete(table)
    .where(and(eq(table.id, id), eq(table.ownerId, owner.id)));

  await removeConnector(id);
}
