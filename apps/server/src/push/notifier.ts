import { schema } from '@lab/db';
import { alertsFor } from '@lab/protocol/alerts';
import { and, eq, getTableColumns, gt } from 'drizzle-orm';

import type { User } from '../account/auth';
import { listUnread } from '../chats/unread';
import { db } from '../core/db';
import { policy } from '../core/policy';
import { every } from '../core/records';
import { report } from '../core/report';
import { sendPush } from './send';

const table = schema.pushSubscription;

const SCAN_MS = 5_000;

const TOLD_LIMIT = 500;

type Watched = Map<string, { next: number; wait: number }>;

const watched = new Map<string, Watched>();

async function subscribers() {
  const rows = await db
    .select({ subscription: getTableColumns(table), user: schema.user })
    .from(table)
    .innerJoin(schema.session, eq(schema.session.id, table.sessionId))
    .innerJoin(schema.user, eq(schema.user.id, schema.session.userId))
    .where(gt(schema.session.expiresAt, new Date()));

  return Map.groupBy(rows, ({ user }) => user.id);
}

async function watch(user: User) {
  const { chats, messages, waiting } = await listUnread(user);

  const alerts = alertsFor({ finished: chats, messages, needsYou: waiting });

  const known = watched.get(user.id);

  const now = Date.now();

  const watching: Watched = new Map(
    alerts.map(({ key }) => [
      key,
      known?.get(key) ?? { next: now, wait: SCAN_MS },
    ])
  );

  watched.set(user.id, watching);

  return {
    alerts,
    due: alerts.filter(({ key }) => (known?.get(key)?.next ?? Infinity) <= now),
    watching,
  };
}

type Alerts = ReturnType<typeof alertsFor>;

type Subscription = typeof table.$inferSelect;

type Subscriber = { subscription: Subscription; user: User };

async function remember(
  { endpoint, sessionId }: Subscription,
  told: readonly string[]
) {
  await db
    .update(table)
    .set({ told: told.slice(-TOLD_LIMIT) })
    .where(and(eq(table.endpoint, endpoint), eq(table.sessionId, sessionId)));
}

async function send(subscription: Subscription, due: Alerts) {
  const told = [...(subscription.told ?? [])];

  const failed = new Array<string>();

  for (const alert of due.filter(({ key }) => !told.includes(key))) {
    try {
      await sendPush(subscription, alert);

      told.push(alert.key);

      await remember(subscription, told);
    } catch (error) {
      report(error);

      failed.push(alert.key);
    }
  }

  return failed;
}

async function tell(id: string, rows: readonly Subscriber[]) {
  const [first] = rows;

  if (!first || !(await policy(id)).active) {
    return;
  }

  const { alerts, due, watching } = await watch(first.user);

  const failed = await Promise.all(
    rows.map(async ({ subscription }) => {
      if (subscription.told) {
        return send(subscription, due);
      }

      await remember(
        subscription,
        alerts.map(({ key }) => key)
      );

      return [];
    })
  );

  for (const key of new Set(failed.flat())) {
    const { wait } = watching.get(key) ?? { wait: SCAN_MS };

    watching.set(key, { next: Date.now() + wait, wait: wait * 2 });
  }
}

export async function notify() {
  const people = await subscribers();

  for (const id of watched.keys()) {
    if (!people.has(id)) {
      watched.delete(id);
    }
  }

  for (const [id, rows] of people) {
    await tell(id, rows).catch(report);
  }
}

export function startNotifier() {
  return every(SCAN_MS, notify);
}
