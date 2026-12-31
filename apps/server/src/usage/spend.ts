import type { ConversationId } from '@earendil-works/pi-durable';
import { schema } from '@lab/db';
import { and, eq, gte, inArray, sql } from 'drizzle-orm';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';

import { db } from '../core/db';
import { allowance } from '../core/policy';
import type { Payer } from '../core/standing';

const table = schema.usageEvent;

export const spendSchema = z.number().positive().max(1_000_000);

const thisMonth = gte(table.createdAt, sql`date_trunc('month', now())`);

const spent = sql`coalesce(sum(${table.cost}), 0)`.mapWith(Number);

export async function monthSpends(workspaceId: number) {
  const rows = await db
    .select({ ownerId: table.ownerId, spent })
    .from(table)
    .where(and(eq(table.workspaceId, workspaceId), thisMonth))
    .groupBy(table.ownerId);

  return new Map(rows.map((row) => [row.ownerId, row.spent]));
}

export async function chatSpends(ids: readonly ConversationId[]) {
  const rows = await db
    .select({ id: table.conversationId, spent })
    .from(table)
    .where(inArray(table.conversationId, [...ids]))
    .groupBy(table.conversationId);

  return new Map(rows.map((row) => [row.id, row.spent]));
}

export async function monthSpend({ userId, workspaceId }: Payer) {
  const [month] = await db
    .select({ spent })
    .from(table)
    .where(
      and(
        eq(table.ownerId, userId),
        eq(table.workspaceId, workspaceId),
        thisMonth
      )
    );

  return month?.spent ?? 0;
}

const dollars = new Intl.NumberFormat('en-US', {
  currency: 'USD',
  style: 'currency',
});

async function checkLimit(payer: Payer, limit: number | undefined) {
  if (limit !== undefined && (await monthSpend(payer)) >= limit) {
    throw new HTTPException(402, {
      message: `You’ve used this month’s ${dollars.format(limit)} limit. Ask the admin to raise it.`,
    });
  }
}

export async function checkSpend(payer: Payer) {
  const { active, limit } = await allowance(payer);

  if (!active) {
    throw new HTTPException(403, { message: 'This account can’t use Lab' });
  }

  await checkLimit(payer, limit);
}

export async function checkAnswer(asker: Payer) {
  const { active, limit } = await allowance(asker);

  if (active) {
    await checkLimit(asker, limit);
  }
}
