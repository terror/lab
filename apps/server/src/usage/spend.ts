import type { ConversationId } from '@earendil-works/pi-durable';
import { schema } from '@lab/db';
import { and, eq, gte, inArray, sql } from 'drizzle-orm';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';

import { db } from '../core/db';
import { policy } from '../core/policy';

const table = schema.usageEvent;

export const spendSchema = z
  .number()
  .positive()
  .max(1_000_000, 'Enter an amount up to $1,000,000');

const thisMonth = gte(table.createdAt, sql`date_trunc('month', now())`);

const spent = sql`coalesce(sum(${table.cost}), 0)`.mapWith(Number);

export async function monthSpends() {
  const rows = await db
    .select({ ownerId: table.ownerId, spent })
    .from(table)
    .where(thisMonth)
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

export async function monthSpend(ownerId: string) {
  const [month] = await db
    .select({ spent })
    .from(table)
    .where(and(eq(table.ownerId, ownerId), thisMonth));

  return month?.spent ?? 0;
}

const dollarFormat = new Intl.NumberFormat('en-US', {
  currency: 'USD',
  style: 'currency',
});

export function dollars(amount: number) {
  return dollarFormat.format(amount);
}

async function checkLimit(ownerId: string, limit: number | undefined) {
  if (limit !== undefined && (await monthSpend(ownerId)) >= limit) {
    throw new HTTPException(402, {
      message: `You’ve used this month’s ${dollars(limit)} limit. Ask the admin to raise it.`,
    });
  }
}

export async function checkSpend(ownerId: string) {
  const { active, spendLimit } = await policy(ownerId);

  if (!active) {
    throw new HTTPException(403, { message: 'This account can’t use Lab' });
  }

  await checkLimit(ownerId, spendLimit);
}

export async function checkAnswer(ownerId: string) {
  const { active, spendLimit } = await policy(ownerId);

  if (active) {
    await checkLimit(ownerId, spendLimit);
  }
}
