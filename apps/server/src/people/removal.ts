import { schema } from '@lab/db';
import { and, eq, lte, sql } from 'drizzle-orm';

import { emailAllowed, isAdmin } from '../account/auth';
import { deleteAccount } from '../account/service';
import { db } from '../core/db';
import { report } from '../core/report';
import { env } from '../env';
import { found } from '../http/found';
import { REMOVAL_DAYS } from '../lengths';

const table = schema.workspaceMember;

const DAY_MS = 86_400_000;

const POLL_MS = 3_600_000;

export function deletionDate(removedAt: Date) {
  return new Date(removedAt.getTime() + REMOVAL_DAYS * DAY_MS);
}

async function erase(id: string, before: Date) {
  const [person] = await db
    .select({ email: table.email })
    .from(table)
    .innerJoin(schema.user, sql`lower(${schema.user.email}) = ${table.email}`)
    .where(and(eq(schema.user.id, id), lte(table.removedAt, before)));

  if (!person || isAdmin(person)) {
    return undefined;
  }

  await deleteAccount(id);

  if (!emailAllowed(person.email, env.LAB_ALLOWED_EMAILS)) {
    await db.delete(table).where(eq(table.email, person.email));
  }

  return person;
}

export function eraseSelf({ email, id }: { email: string; id: string }) {
  const address = email.toLowerCase();

  return deleteAccount(id, async (tx) => {
    await tx.delete(table).where(eq(table.email, address));

    if (emailAllowed(address, env.LAB_ALLOWED_EMAILS)) {
      await tx.insert(table).values({ email: address, removedAt: new Date() });
    }
  });
}

export async function eraseNow(id: string) {
  found(await erase(id, new Date()), 'Person not found');
}

export async function eraseDue(now = new Date()) {
  const before = new Date(now.getTime() - REMOVAL_DAYS * DAY_MS);

  const due = await db
    .select({ id: schema.user.id })
    .from(table)
    .innerJoin(schema.user, sql`lower(${schema.user.email}) = ${table.email}`)
    .where(lte(table.removedAt, before));

  for (const { id } of due) {
    await erase(id, before).catch(report);
  }
}

export function startRemovals() {
  const timer = setInterval(() => {
    void eraseDue().catch(report);
  }, POLL_MS);

  void eraseDue().catch(report);

  return () => clearInterval(timer);
}
