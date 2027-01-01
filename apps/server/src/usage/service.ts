import { schema } from '@lab/db';
import { and, desc, eq, gte, sql } from 'drizzle-orm';

import { db } from '../core/db';
import { policy } from '../core/policy';
import { lasting, openChats } from '../core/records';
import { queryRows } from '../core/rows';
import { ownerTimezone } from '../core/timezone';
import { modelMaker, plainName } from '../models/maker';
import { models } from '../models/models';
import { flushUsage } from './events';
import { monthSpend } from './spend';

const table = schema.usageEvent;

export async function readBudget(ownerId: string) {
  const [row] = await db
    .select({ limit: schema.spendBudget.monthlyLimit })
    .from(schema.spendBudget)
    .where(eq(schema.spendBudget.ownerId, ownerId));

  const { spendLimit } = await policy(ownerId);

  return {
    cap: spendLimit ?? null,
    limit: row?.limit ?? null,
    spent: await monthSpend(ownerId),
  };
}

export async function setBudget(ownerId: string, limit: number | null) {
  if (limit === null) {
    await db
      .delete(schema.spendBudget)
      .where(eq(schema.spendBudget.ownerId, ownerId));
    return;
  }

  await db
    .insert(schema.spendBudget)
    .values({ monthlyLimit: limit, ownerId })
    .onConflictDoUpdate({
      set: { monthlyLimit: limit },
      target: schema.spendBudget.ownerId,
    });
}

export function recentlyUsedModels() {
  return db
    .selectDistinct({ id: table.model, provider: table.provider })
    .from(table)
    .where(
      and(
        eq(table.kind, 'response'),
        gte(table.createdAt, sql`now() - interval '30 days'`)
      )
    );
}

function modelName(provider: string, id: string) {
  const known = models.getModel(provider, id);

  if (known) {
    return plainName(known.name);
  }

  return id
    .slice(id.lastIndexOf('/') + 1)
    .split('-')
    .map((word) =>
      word === 'gpt' ? 'GPT' : word.charAt(0).toUpperCase() + word.slice(1)
    )
    .join(' ');
}

const input = sql`${table.input} + ${table.cacheRead} + ${table.cacheWrite}`;

function total<T>(expression: ReturnType<typeof sql<T>>) {
  return sql`coalesce(sum(${expression}), 0)`.mapWith(Number);
}

export async function usageReport(ownerId: string, days: number) {
  await flushUsage();

  const zone = await ownerTimezone(ownerId);

  const today = sql`date_trunc('day', now() at time zone ${zone})`;
  const first = sql`${today} - make_interval(days => ${days - 1})`;
  const since = sql`(${first}) at time zone ${zone} at time zone 'UTC'`;
  const local = sql`date_trunc('day', ${table.createdAt} at time zone 'UTC' at time zone ${zone})`;

  const scope = and(eq(table.ownerId, ownerId), gte(table.createdAt, since));

  const totals = {
    cost: total(sql`${table.cost}`),
    input: total(input),
    output: total(sql`${table.output}`),
    responses: sql`count(*) filter (where ${table.kind} = 'response')`.mapWith(
      Number
    ),
  };

  const [summary] = await db.select(totals).from(table).where(scope);

  const daily = await queryRows<{
    cost: number;
    date: string;
    tokens: number;
  }>(
    sql`
    select
      to_char(day, 'YYYY-MM-DD') as date,
      coalesce(sum(${table.cost}), 0)::float8 as cost,
      coalesce(sum(${input} + ${table.output}), 0)::float8 as tokens
    from generate_series(${first}, ${today}, interval '1 day') as day
    left join ${table}
      on ${local} = day
      and ${scope}
    group by day
    order by day
  `
  );

  const used = await db
    .select({
      cost: totals.cost,
      input: totals.input,
      model: table.model,
      output: totals.output,
      provider: table.provider,
      responses: totals.responses,
    })
    .from(table)
    .where(scope)
    .groupBy(table.provider, table.model)
    .orderBy(desc(totals.cost), table.provider, table.model);

  const conversations = await db
    .select({
      cost: totals.cost,
      id: schema.conversation.id,
      title: schema.conversation.title,
    })
    .from(table)
    .innerJoin(
      schema.conversation,
      and(
        eq(schema.conversation.id, table.conversationId),
        lasting,
        openChats(ownerId)
      )
    )
    .where(scope)
    .groupBy(schema.conversation.id, schema.conversation.title)
    .orderBy(desc(totals.cost))
    .limit(5);

  return {
    conversations,
    daily,
    models: used.map((row) => {
      const { model: id, provider } = row;
      const name = modelName(provider, id);

      return { ...row, maker: modelMaker({ id, name, provider }), name };
    }),
    summary,
  };
}
