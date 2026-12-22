import { schema } from '@lab/db';
import { and, eq, gte, sql } from 'drizzle-orm';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';

import { db } from '../core/db';
import { policy } from '../core/policy';

const table = schema.usageEvent;

export const spendSchema = z.number().positive().max(1_000_000);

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

export async function monthSpend(ownerId: string) {
  const [month] = await db
    .select({ spent })
    .from(table)
    .where(and(eq(table.ownerId, ownerId), thisMonth));

  return month?.spent ?? 0;
}

const dollars = new Intl.NumberFormat('en-US', {
  currency: 'USD',
  style: 'currency',
});

export async function checkSpend(ownerId: string) {
  const { active, spendLimit: limit } = await policy(ownerId);

  if (!active) {
    throw new HTTPException(403, { message: 'This account can’t use Lab' });
  }

  if (limit !== undefined && (await monthSpend(ownerId)) >= limit) {
    throw new HTTPException(402, {
      message: `You’ve used this month’s ${dollars.format(limit)} limit. Ask the admin to raise it.`,
    });
  }
}
