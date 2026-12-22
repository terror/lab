import { schema } from '@lab/db';
import { and, asc, eq, isNotNull, notExists, sql } from 'drizzle-orm';
import { HTTPException } from 'hono/http-exception';

import { access, isAdmin } from '../account/auth';
import { db } from '../core/db';
import { memberLimit } from '../core/policy';
import { flushHelperUsage } from '../usage/helpers';
import { flushUsage } from '../usage/routes';
import { monthSpends } from '../usage/spend';
import { deletionDate } from './removal';

const table = schema.workspaceMember;

async function joined() {
  const users = await db
    .select({
      email: schema.user.email,
      emailVerified: schema.user.emailVerified,
      id: schema.user.id,
      image: schema.user.image,
      name: schema.user.name,
    })
    .from(schema.user)
    .orderBy(asc(schema.user.createdAt));

  const people = await Promise.all(
    users.map(async (user) => ({ ...user, access: await access(user) }))
  );

  return people.filter((person) => person.access !== 'uninvited');
}

export async function listPeople() {
  await Promise.all([flushUsage(), flushHelperUsage()]);

  const [users, members, spends] = await Promise.all([
    joined(),
    db.select().from(table).orderBy(asc(table.createdAt)),
    monthSpends(),
  ]);

  const records = new Map(members.map((member) => [member.email, member]));

  const emails = new Set(users.map(({ email }) => email.toLowerCase()));

  return {
    invites: members
      .filter(({ email, removedAt }) => !removedAt && !emails.has(email))
      .map(({ createdAt, email, id }) => ({
        createdAt: createdAt.toISOString(),
        email,
        id,
      })),
    people: users
      .filter((user) => user.access !== 'removed')
      .map(({ access: standing, email, id, image, name }) => ({
        admin: isAdmin({ email }),
        email,
        id,
        image,
        limit: isAdmin({ email })
          ? null
          : memberLimit(records.get(email.toLowerCase())?.monthlyLimit),
        name,
        spent: spends.get(id) ?? 0,
        suspended: standing === 'suspended',
      }))
      .toSorted((a, b) => Number(b.admin) - Number(a.admin)),
    removed: users.flatMap(({ access: standing, email, id, image, name }) => {
      const removedAt = records.get(email.toLowerCase())?.removedAt;

      return standing === 'removed' && removedAt
        ? [
            {
              deletesAt: deletionDate(removedAt).toISOString(),
              email,
              id,
              image,
              name,
            },
          ]
        : [];
    }),
  };
}

export async function invite(invitedBy: string, email: string) {
  const { people, removed } = await listPeople();

  if (people.some((person) => person.email.toLowerCase() === email)) {
    throw new HTTPException(409, { message: 'They already use Lab' });
  }

  if (removed.some((person) => person.email.toLowerCase() === email)) {
    throw new HTTPException(409, {
      message: 'They were removed. Restore their access instead.',
    });
  }

  const [member] = await db
    .insert(table)
    .values({ email, invitedBy })
    .onConflictDoUpdate({
      set: { invitedBy, removedAt: null, suspendedAt: null },
      setWhere: isNotNull(table.removedAt),
      target: table.email,
    })
    .returning({ id: table.id });

  if (!member) {
    throw new HTTPException(409, { message: 'They’re already invited' });
  }
}

export async function cancelInvite(id: number) {
  const [member] = await db
    .delete(table)
    .where(
      and(
        eq(table.id, id),
        notExists(
          db
            .select({ id: schema.user.id })
            .from(schema.user)
            .where(sql`lower(${schema.user.email}) = ${table.email}`)
        )
      )
    )
    .returning({ id: table.id });

  if (!member) {
    throw new HTTPException(404, { message: 'Invite not found' });
  }
}
