import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import { schema } from '@lab/db';
import { userDocs } from '@lab/harness';
import { and, desc, eq, gte, isNull, sql } from 'drizzle-orm';
import { Hono } from 'hono';
import { z } from 'zod';

import { requireUser } from '../account/auth';
import { db } from '../core/db';
import { harness } from '../core/harness';
import { policy } from '../core/policy';
import { validator } from '../http/validator';
import { models as catalog } from '../models/models';
import { flushUsage } from './events';
import { flushHelperUsage } from './helpers';
import { monthSpend, spendSchema } from './spend';

const table = schema.usageEvent;

function modelName(provider: string, id: string) {
  return (
    catalog.getModel(provider, id)?.name ??
    id
      .slice(id.lastIndexOf('/') + 1)
      .split('-')
      .map((word) =>
        word === 'gpt' ? 'GPT' : word.charAt(0).toUpperCase() + word.slice(1)
      )
      .join(' ')
  );
}

const input = sql`${table.input} + ${table.cacheRead} + ${table.cacheWrite}`;

const range = validator(
  'query',
  z.object({ days: z.coerce.number().int().min(1).max(365).default(30) })
);

function total<T>(expression: ReturnType<typeof sql<T>>) {
  return sql`coalesce(sum(${expression}), 0)`.mapWith(Number);
}

const budgetBody = validator(
  'json',
  z.object({ limit: spendSchema.nullable() })
);

async function budget(ownerId: string) {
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

const usage = new Hono()
  .use(requireUser)
  .get('/budget', async (c) => {
    await Promise.all([flushUsage(), flushHelperUsage()]);

    return c.json(await budget(c.get('user').id));
  })
  .put('/budget', budgetBody, async (c) => {
    const user = c.get('user');

    const { limit } = c.req.valid('json');

    if (limit === null) {
      await db
        .delete(schema.spendBudget)
        .where(eq(schema.spendBudget.ownerId, user.id));
    } else {
      await db
        .insert(schema.spendBudget)
        .values({ monthlyLimit: limit, ownerId: user.id })
        .onConflictDoUpdate({
          set: { monthlyLimit: limit },
          target: schema.spendBudget.ownerId,
        });
    }

    return c.json(await budget(user.id));
  })
  .get('/', range, async (c) => {
    const user = c.get('user');

    const { days } = c.req.valid('query');

    await Promise.all([flushUsage(), flushHelperUsage()]);

    const zone =
      (await harness().snapshot(userDocs.profile, user.id, BACKGROUND_CONTEXT))
        ?.timezone ?? 'UTC';

    const today = sql`date_trunc('day', now() at time zone ${zone})`;
    const first = sql`${today} - make_interval(days => ${days - 1})`;
    const since = sql`(${first}) at time zone ${zone} at time zone 'UTC'`;
    const local = sql`date_trunc('day', ${table.createdAt} at time zone 'UTC' at time zone ${zone})`;

    const scope = and(eq(table.ownerId, user.id), gte(table.createdAt, since));

    const totals = {
      cost: total(sql`${table.cost}`),
      input: total(input),
      output: total(sql`${table.output}`),
      responses:
        sql`count(*) filter (where ${table.kind} = 'response')`.mapWith(Number),
    };

    const [summary] = await db.select(totals).from(table).where(scope);

    const daily = await db.execute<{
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
        and ${table.ownerId} = ${user.id}
        and ${gte(table.createdAt, since)}
      group by day
      order by day
    `
    );

    const models = await db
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
          isNull(schema.conversation.deletedAt)
        )
      )
      .where(scope)
      .groupBy(schema.conversation.id, schema.conversation.title)
      .orderBy(desc(totals.cost))
      .limit(5);

    return c.json({
      conversations,
      daily: [...daily].map(({ cost, date, tokens }) => ({
        cost: Number(cost),
        date,
        tokens: Number(tokens),
      })),
      models: models.map((row) => ({
        ...row,
        name: modelName(row.provider, row.model),
      })),
      summary,
    });
  });

export default usage;
