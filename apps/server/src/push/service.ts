import { schema } from '@lab/db';
import { sql } from 'drizzle-orm';

import { db } from '../core/db';

const table = schema.pushSubscription;

type Subscription = {
  endpoint: string;
  keys: { auth: string; p256dh: string };
};

export async function subscribe(
  sessionId: string,
  { endpoint, keys }: Subscription
) {
  const values = { ...keys, sessionId };

  await db
    .insert(table)
    .values({ ...values, endpoint })
    .onConflictDoUpdate({
      set: {
        ...values,
        told: sql`case when ${table.sessionId} = excluded.session_id then ${table.told} end`,
      },
      target: table.endpoint,
    });
}
