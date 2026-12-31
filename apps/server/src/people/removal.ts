import { schema } from '@lab/db';
import { REMOVAL_DAYS } from '@lab/protocol/lengths';
import { and, eq, lte } from 'drizzle-orm';

import { removeLink } from '../account/passwords';
import { accountAddress } from '../account/roster';
import { db } from '../core/db';
import { report } from '../core/report';
import { emailAllowed, isAdmin } from '../core/standing';
import { every } from '../core/turns';
import { LEGACY_PATH_WORKSPACE } from '../core/workspaces';
import { env } from '../env';
import { found } from '../http/found';
import { deleteAccount } from './deletion';

const table = schema.workspaceMember;

const here = eq(table.workspaceId, LEGACY_PATH_WORKSPACE);

const DAY_MS = 86_400_000;

const POLL_MS = 3_600_000;

export function deletionDate(removedAt: Date) {
  return new Date(removedAt.getTime() + REMOVAL_DAYS * DAY_MS);
}

async function erase(id: string, before: Date) {
  const [person] = await db
    .select({ email: table.email })
    .from(table)
    .innerJoin(schema.user, eq(accountAddress, table.email))
    .where(and(here, eq(schema.user.id, id), lte(table.removedAt, before)));

  if (!person || isAdmin(person)) {
    return undefined;
  }

  await deleteAccount({ email: person.email, id });

  if (!emailAllowed(person.email, env.LAB_ALLOWED_EMAILS)) {
    await db.delete(table).where(and(here, eq(table.email, person.email)));
  }

  return person;
}

export function eraseSelf({ email, id }: { email: string; id: string }) {
  const address = email.toLowerCase();

  return deleteAccount({ email, id }, async (tx) => {
    await removeLink(tx, address);

    await tx.delete(table).where(and(here, eq(table.email, address)));

    if (emailAllowed(address, env.LAB_ALLOWED_EMAILS)) {
      await tx.insert(table).values({
        allowedByServer: true,
        email: address,
        removedAt: new Date(),
        workspaceId: LEGACY_PATH_WORKSPACE,
      });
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
    .innerJoin(schema.user, eq(accountAddress, table.email))
    .where(and(here, lte(table.removedAt, before)));

  for (const { id } of due) {
    await erase(id, before).catch(report);
  }
}

export function startRemovals() {
  return every(POLL_MS, eraseDue, { immediately: true });
}
