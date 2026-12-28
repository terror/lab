import { alertsFor } from '@lab/client/alerts';
import { schema } from '@lab/db';
import { eq, getTableColumns, gt } from 'drizzle-orm';

import type { User } from '../account/auth';
import { listUnread } from '../chats/unread';
import { db } from '../core/db';
import { policy } from '../core/policy';
import { every } from '../core/records';
import { report } from '../core/report';
import { sendPush } from './send';

const table = schema.pushSubscription;

const SCAN_MS = 5_000;

type Told = Map<string, 'pending' | 'told'>;

const told = new Map<string, Told>();

async function subscribers() {
  const rows = await db
    .select({ subscription: getTableColumns(table), user: schema.user })
    .from(table)
    .innerJoin(schema.session, eq(schema.session.id, table.sessionId))
    .innerJoin(schema.user, eq(schema.user.id, schema.session.userId))
    .where(gt(schema.session.expiresAt, new Date()));

  return Map.groupBy(rows, ({ user }) => user.id);
}

async function newAlerts(user: User) {
  const { chats, messages, waiting } = await listUnread(user);

  const alerts = alertsFor({ finished: chats, messages, needsYou: waiting });

  const known = told.get(user.id);

  if (!known) {
    told.set(user.id, new Map(alerts.map(({ key }) => [key, 'told'])));

    return [];
  }

  told.set(
    user.id,
    new Map([
      ...[...known].filter(([, state]) => state === 'told'),
      ...alerts.map(
        ({ key }) => [key, known.has(key) ? 'told' : 'pending'] as const
      ),
    ])
  );

  return alerts.filter(({ key }) => known.get(key) === 'pending');
}

type Subscriber = { subscription: typeof table.$inferSelect; user: User };

async function tell(id: string, rows: readonly Subscriber[]) {
  const [first] = rows;

  if (!first || !(await policy(id)).active) {
    return;
  }

  for (const alert of await newAlerts(first.user)) {
    await Promise.all(
      rows.map(({ subscription }) =>
        sendPush(subscription, alert).catch(report)
      )
    );
  }
}

export async function notify() {
  const people = await subscribers();

  for (const id of told.keys()) {
    if (!people.has(id)) {
      told.delete(id);
    }
  }

  for (const [id, rows] of people) {
    await tell(id, rows).catch(report);
  }
}

export function startNotifier() {
  return every(SCAN_MS, notify);
}
