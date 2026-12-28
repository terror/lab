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

type Told = { pending: Set<string>; settled: Set<string> };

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
    told.set(user.id, {
      pending: new Set(),
      settled: new Set(alerts.map(({ key }) => key)),
    });

    return [];
  }

  const unsettled = alerts.filter(({ key }) => !known.settled.has(key));

  const due = unsettled.filter(({ key }) => known.pending.has(key));

  known.pending = new Set(unsettled.map(({ key }) => key));

  for (const { key } of due) {
    known.settled.add(key);
  }

  return due;
}

export async function notify() {
  const people = await subscribers();

  for (const id of told.keys()) {
    if (!people.has(id)) {
      told.delete(id);
    }
  }

  for (const [id, rows] of people) {
    const [first] = rows;

    if (!first || !(await policy(id)).active) {
      continue;
    }

    for (const alert of await newAlerts(first.user)) {
      await Promise.all(
        rows.map(({ subscription }) =>
          sendPush(subscription, alert).catch(report)
        )
      );
    }
  }
}

export function startNotifier() {
  return every(SCAN_MS, notify);
}
