import type { ConversationId } from '@earendil-works/pi-durable';
import { schema } from '@lab/db';
import {
  type SQL,
  and,
  asc,
  desc,
  eq,
  gte,
  inArray,
  isNull,
  lt,
  max,
  ne,
  or,
  sql,
} from 'drizzle-orm';

import { db } from '../core/db';
import { toConversationId } from '../core/ids';
import {
  contains,
  follows,
  lasting,
  notTrashed,
  ownsOrFollows,
} from '../core/records';
import { queryRows } from '../core/rows';
import { plain, storable } from '../core/text';
import { ancestors, lineage, within } from '../transcript/lineage';

const table = schema.messageText;

const START = '\u0001';

const STOP = '\u0002';

const OPENING_LENGTH = 200;

const LINK = String.raw`\[([^][]+)\]\([^)[]*\)`;

const MARKED_LENGTH = 20_000;

const MARKED_MESSAGES = 50;

export type Period = { after?: string; before?: string; timezone: string };

export type Segment = { match: boolean; text: string };

export type MessageMatch = {
  entryId: number;
  id: ConversationId;
  projectId: number | null;
  snippet: Segment[];
  title: string | null;
  updatedAt: string;
};

function segments(headline: string): Segment[] {
  return plain(headline)
    .split(START)
    .flatMap((part, index) => {
      if (index === 0) {
        return [{ match: false, text: part }];
      }

      const [matched = '', rest = ''] = part.split(STOP);

      return [
        { match: true, text: matched },
        { match: false, text: rest },
      ];
    })
    .filter(({ text }) => text.length > 0);
}

function markedSnippet(snippet: readonly Segment[]) {
  return snippet
    .map(({ match, text }) => (match ? `**${text}**` : text))
    .join('');
}

function dayStart(date: string, timezone: string, days: number) {
  return sql`((${date}::date + ${days}::integer)::timestamp at time zone ${timezone}) at time zone 'UTC'`;
}

function during({ after, before, timezone }: Period) {
  return and(
    after === undefined
      ? undefined
      : gte(table.createdAt, dayStart(after, timezone, 0)),
    before === undefined
      ? undefined
      : lt(table.createdAt, dayStart(before, timezone, 1))
  );
}

async function chatsDuring(
  ownerId: string,
  period: Period,
  {
    agents,
    exclude,
    limit,
  }: { agents: boolean; exclude?: ConversationId; limit: number }
) {
  const updatedAt = max(table.createdAt);

  const rows = await db
    .select({
      id: schema.conversation.id,
      opening: sql<
        string | null
      >`left((array_agg(${table.text} order by ${table.entryId}) filter (where ${table.role} = 'user'))[1], ${OPENING_LENGTH})`,
      title: schema.conversation.title,
      updatedAt,
    })
    .from(schema.conversation)
    .innerJoin(
      shownMessages(ownerId),
      eq(table.conversationId, schema.conversation.id)
    )
    .where(
      and(
        eq(table.ownerId, ownerId),
        exclude === undefined ? undefined : ne(schema.conversation.id, exclude),
        agents ? undefined : isNull(schema.conversation.agent),
        lasting,
        notTrashed,
        isNull(schema.conversation.sharedAt),
        during(period)
      )
    )
    .groupBy(schema.conversation.id)
    .orderBy(desc(updatedAt))
    .limit(limit);

  return rows.map(({ id, opening, title, updatedAt: at }) => ({
    id,
    snippet: plain(opening ?? ''),
    title,
    updatedAt: at?.toISOString() ?? '',
  }));
}

const messageColumns = sql.join(
  [
    table.createdAt,
    table.entryId,
    table.ownerId,
    table.role,
    table.search,
    table.text,
  ],
  sql`, `
);

function inheritedMessages(userId: string, where: SQL = sql`true`) {
  return sql`(
    select distinct on (${table.entryId}) ancestor.id, ${messageColumns}
    from ${ancestors(userId, ownsOrFollows(userId))}
    cross join lateral (
      select *
      from ${table}
      where ${table.conversationId} = ancestor.source
        and ${table.entryId} <= ancestor.cutoff
        and ${where}
      offset 0
    ) as ${table}
    where ancestor.hidden
    order by ${table.entryId}, ancestor.id desc
  )`;
}

function shownMessages(userId: string) {
  return sql`(
    select ${table.conversationId}, ${messageColumns}
    from ${table}
    union all
    ${inheritedMessages(userId)}
  ) as ${table}`;
}

function followedMessages(userId: string, where: SQL) {
  const followed = db
    .select({ id: schema.conversation.id })
    .from(schema.conversation)
    .where(and(ne(schema.conversation.ownerId, userId), follows(userId)));

  return sql`
    select ${table.conversationId}, ${messageColumns}
    from ${table}
    where ${inArray(table.conversationId, followed)}
      and ${where}
  `;
}

function matchingMessages(userId: string, where: SQL, shared: boolean) {
  return sql`(
    select ${table.conversationId}, ${messageColumns}
    from ${table}
    where ${table.ownerId} = ${userId}
      and ${where}
    ${shared ? sql`union all ${followedMessages(userId, where)}` : sql``}
    union all
    ${inheritedMessages(userId, where)}
  ) as ${table}`;
}

function searchTerms(query: string) {
  const phrases = storable(query).match(/"[^"]+"|[^\s"]+/g) ?? [];

  const anyPhrase = phrases
    .map((phrase) => `"${phrase.replaceAll('"', '')}"`)
    .join(' or ');

  return sql`websearch_to_tsquery('english', ${anyPhrase})`;
}

const MARKS = `StartSel=${START}, StopSel=${STOP}`;

export async function findMessages(id: ConversationId, query: string) {
  const terms = searchTerms(query);

  const exact = storable(query).replaceAll('"', '').trim();

  const rows = await db
    .select({
      entryId: table.entryId,
      marked: sql<
        string | null
      >`case when row_number() over (order by ${table.entryId}) <= ${MARKED_MESSAGES} then ts_headline('english', left(${table.text}, ${MARKED_LENGTH}), ${terms}, ${`HighlightAll=true, ${MARKS}`}) end`,
    })
    .from(table)
    .where(
      and(
        within(await lineage(id), table),
        or(
          sql`${table.search} @@ ${terms}`,
          exact ? contains(table.text, exact) : undefined
        )
      )
    )
    .orderBy(asc(table.entryId));

  const words = rows.flatMap(({ marked }) =>
    segments(marked ?? '').flatMap(({ match, text }) =>
      match ? [text.toLowerCase()] : []
    )
  );

  return {
    entries: rows.map(({ entryId }) => entryId),
    words: [...new Set(words)],
  };
}

export async function searchMessages(
  ownerId: string,
  query: string,
  {
    agents = true,
    exclude,
    limit,
    period = { timezone: 'UTC' },
    shared = false,
  }: {
    agents?: boolean;
    exclude?: ConversationId;
    limit: number;
    period?: Period;
    shared?: boolean;
  }
): Promise<MessageMatch[]> {
  const terms = searchTerms(query);

  const matches = sql`${table.search} @@ ${terms} and ${during(period) ?? sql`true`}`;

  const options = `MaxWords=24, MinWords=8, ${MARKS}`;

  const rows = await queryRows<{
    entry_id: number;
    id: number;
    project_id: number | null;
    snippet: string;
    title: string | null;
    updated_at: string;
  }>(sql`
    with best as (
      select
        ${table.conversationId} as id,
        ${schema.conversation.title} as title,
        max(${schema.conversation.projectId}) filter (where ${schema.conversation.ownerId} = ${ownerId}) as project_id,
        max(${table.createdAt})::text as updated_at,
        max(ts_rank(${table.search}, ${terms})) as score,
        (array_agg(
          ${table.entryId} order by ts_rank(${table.search}, ${terms}) desc, ${table.entryId}
        ))[1] as entry_id
      from ${matchingMessages(ownerId, matches, shared)}
      join ${schema.conversation} on ${schema.conversation.id} = ${table.conversationId}
      where ${shared ? ownsOrFollows(ownerId) : and(eq(table.ownerId, ownerId), isNull(schema.conversation.sharedAt))}
        and ${table.conversationId} <> ${exclude ?? 0}
        and ${lasting}
        and ${notTrashed}
        and ${agents ? sql`true` : isNull(schema.conversation.agent)}
      group by ${table.conversationId}, ${schema.conversation.title}, ${schema.conversation.projectId}
      order by score desc
      limit ${limit}
    )
    select
      best.entry_id,
      best.id,
      best.title,
      best.project_id,
      best.updated_at,
      ts_headline('english', regexp_replace(${table.text}, ${LINK}, '\\1', 'g'), ${terms}, ${options}) as snippet
    from best
    join ${table} on ${table.entryId} = best.entry_id
    order by best.score desc
  `);

  return rows.map((row) => ({
    entryId: row.entry_id,
    id: toConversationId(row.id),
    projectId: row.project_id,
    snippet: segments(row.snippet),
    title: row.title,
    updatedAt: new Date(`${row.updated_at}+0000`).toISOString(),
  }));
}

export async function findChats(
  ownerId: string,
  query: string | undefined,
  {
    agents = true,
    exclude,
    limit,
    period,
  }: {
    agents?: boolean;
    exclude?: ConversationId;
    limit: number;
    period: Period;
  }
) {
  if (!query) {
    return chatsDuring(ownerId, period, { agents, exclude, limit });
  }

  const matches = await searchMessages(ownerId, query, {
    agents,
    exclude,
    limit,
    period,
  });

  return matches.map(({ id, snippet, title, updatedAt }) => ({
    id,
    snippet: markedSnippet(snippet),
    title,
    updatedAt,
  }));
}
