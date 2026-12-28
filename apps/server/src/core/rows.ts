import type { SQL } from 'drizzle-orm';

import { db } from './db';

export async function queryRows<Row>(query: SQL): Promise<Row[]> {
  return [...(await db.execute(query))] as Row[];
}
