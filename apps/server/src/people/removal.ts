import { schema } from '@lab/db';
import { REMOVAL_DAYS } from '@lab/protocol/lengths';
import { and, eq, lte } from 'drizzle-orm';
import { HTTPException } from 'hono/http-exception';

import { removeLink } from '../account/passwords';
import { accountAddress } from '../account/roster';
import { db } from '../core/db';
import { report } from '../core/report';
import { emailAllowed, isAdmin } from '../core/standing';
import { every } from '../core/turns';
import { env } from '../env';
import { found } from '../http/found';
import { deleteAccount } from './deletion';

const table = schema.workspaceMember;

const DAY_MS = 86_400_000;

const POLL_MS = 3_600_000;

export function deletionDate(removedAt: Date) {
  return new Date(removedAt.getTime() + REMOVAL_DAYS * DAY_MS);
}

async function removedPerson(id: string, before: Date) {
  const [person] = await db
    .select({ email: table.email })
    .from(table)
    .innerJoin(schema.user, eq(accountAddress, table.email))
    .where(and(eq(schema.user.id, id), lte(table.removedAt, before)));

  return person && !isAdmin(person) ? person : undefined;
}

async function erase(id: string, before: Date) {
  const person = await removedPerson(id, before);

  if (!person) {
    return false;
  }

  const { email } = person;

  return deleteAccount(
    { email, id },
    {
      due: async () => (await removedPerson(id, before)) !== undefined,
      forget: async (tx) => {
        if (!emailAllowed(email, env.LAB_ALLOWED_EMAILS)) {
          await tx.delete(table).where(eq(table.email, email));
        }
      },
    }
  );
}

export async function eraseSelf({ email, id }: { email: string; id: string }) {
  const address = email.toLowerCase();

  await deleteAccount(
    { email, id },
    {
      forget: async (tx) => {
        await removeLink(tx, address);

        await tx.delete(table).where(eq(table.email, address));

        if (emailAllowed(address, env.LAB_ALLOWED_EMAILS)) {
          await tx.insert(table).values({
            allowedByServer: true,
            email: address,
            removedAt: new Date(),
          });
        }
      },
    }
  );
}

export async function eraseNow(id: string) {
  if (await erase(id, new Date())) {
    return;
  }

  const [person] = await db
    .select({ email: schema.user.email })
    .from(schema.user)
    .where(eq(schema.user.id, id));

  const { email } = found(person, 'Person not found');

  if (isAdmin({ email })) {
    throw new HTTPException(403, { message: 'The admin can’t be removed' });
  }

  throw new HTTPException(409, { message: 'Remove this person first' });
}

export async function eraseDue(now = new Date()) {
  const before = new Date(now.getTime() - REMOVAL_DAYS * DAY_MS);

  const due = await db
    .select({ id: schema.user.id })
    .from(table)
    .innerJoin(schema.user, eq(accountAddress, table.email))
    .where(lte(table.removedAt, before));

  for (const { id } of due) {
    await erase(id, before).catch(report);
  }
}

export function startRemovals() {
  return every(POLL_MS, eraseDue, { immediately: true });
}
