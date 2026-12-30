import { schema } from '@lab/db';
import type { sortSchema } from '@lab/protocol/schemas';
import { type AnyColumn, type SQL, sql } from 'drizzle-orm';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';

type Sort = z.infer<typeof sortSchema>;

type SortColumns = Record<'createdAt' | 'lastMessageAt' | 'title', AnyColumn>;

function timestamp(value: string) {
  const iso = `${value.replace(' ', 'T')}Z`;

  const date = new Date(iso);

  return (
    /^(?!0000)\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(\.\d{1,6})?$/.test(value) &&
    !Number.isNaN(date.getTime()) &&
    date.toISOString().slice(0, 19) === iso.slice(0, 19)
  );
}

const valueTypes = {
  boolean: (value: string) => value === 'true' || value === 'false',
  text: (value: string) => !value.includes('\0'),
  timestamp,
};

type ValueType = keyof typeof valueTypes;

export const sorts: Record<
  Sort,
  {
    ascending: boolean;
    keys: (columns: SortColumns) => SQL[];
    types: ValueType[];
  }
> = {
  activity: {
    ascending: false,
    keys: ({ lastMessageAt }) => [sql`${lastMessageAt}`],
    types: ['timestamp'],
  },
  created: {
    ascending: false,
    keys: ({ createdAt }) => [sql`${createdAt}`],
    types: ['timestamp'],
  },
  title: {
    ascending: true,
    keys: ({ title }) => [
      sql`${title} is null`,
      sql`lower(coalesce(${title}, ''))`,
    ],
    types: ['boolean', 'text'],
  },
};

const positionSchema = z.tuple([z.array(z.string()), z.number().int()]);

export function encode(values: string[], id: number) {
  return Buffer.from(JSON.stringify([values, id])).toString('base64url');
}

function decode(cursor: string) {
  try {
    return positionSchema.parse(
      JSON.parse(Buffer.from(cursor, 'base64url').toString())
    );
  } catch {
    throw new HTTPException(400, { message: 'Invalid cursor' });
  }
}

export function after(cursor: string, sort: Sort) {
  const { ascending, keys, types } = sorts[sort];

  const [values, id] = decode(cursor);

  if (
    values.length !== types.length ||
    types.some((type, index) => !valueTypes[type](values[index] ?? ''))
  ) {
    throw new HTTPException(400, { message: 'Invalid cursor' });
  }

  const columns = [
    ...keys(schema.conversation),
    sql`${schema.conversation.id}`,
  ];

  const position = [
    ...values.map(
      (value, index) => sql`${value}::${sql.raw(types[index] ?? 'text')}`
    ),
    sql`${id}`,
  ];

  const row = sql`(${sql.join(columns, sql`, `)})`;

  const target = sql`(${sql.join(position, sql`, `)})`;

  return ascending ? sql`${row} > ${target}` : sql`${row} < ${target}`;
}
