import { schema } from '@lab/db';
import { and, asc, eq, notExists, sql } from 'drizzle-orm';
import { HTTPException } from 'hono/http-exception';

import { access, isAdmin } from '../account/auth';
import { db } from '../core/db';
import { memberLimit } from '../core/policy';
import { flushHelperUsage } from '../usage/helpers';
import { flushUsage } from '../usage/routes';
import { monthSpends } from '../usage/spend';
import { emailReady } from './email';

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

  const limits = new Map(
    members.map(({ email, monthlyLimit }) => [email, monthlyLimit])
  );

  const emails = new Set(users.map(({ email }) => email.toLowerCase()));

  return {
    canEmail: emailReady(),
    invites: members
      .filter(({ email }) => !emails.has(email))
      .map(({ createdAt, email, id }) => ({
        createdAt: createdAt.toISOString(),
        email,
        id,
      })),
    people: users
      .map(({ access: standing, email, id, image, name }) => ({
        admin: isAdmin({ email }),
        email,
        id,
        image,
        limit: isAdmin({ email })
          ? null
          : memberLimit(limits.get(email.toLowerCase())),
        name,
        spent: spends.get(id) ?? 0,
        suspended: standing === 'suspended',
      }))
      .toSorted((a, b) => Number(b.admin) - Number(a.admin)),
  };
}

export async function invite(invitedBy: string, email: string) {
  const { people } = await listPeople();

  if (people.some((person) => person.email.toLowerCase() === email)) {
    throw new HTTPException(409, { message: 'They already use Lab' });
  }

  const [member] = await db
    .insert(table)
    .values({ email, invitedBy })
    .onConflictDoNothing()
    .returning({ id: table.id });

  if (!member) {
    throw new HTTPException(409, { message: 'They’re already invited' });
  }
}

export async function invitedEmail(id: number) {
  const [member] = await db
    .select({ email: table.email })
    .from(table)
    .where(eq(table.id, id));

  return member?.email;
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
