import { schema } from '@lab/db';
import { and, asc, eq, notExists, sql } from 'drizzle-orm';
import { HTTPException } from 'hono/http-exception';

import { allowed, isAdmin } from '../account/auth';
import { db } from '../core/db';
import { emailReady } from './email';

const table = schema.workspaceMember;

async function joined() {
  const users = await db
    .select({
      email: schema.user.email,
      emailVerified: schema.user.emailVerified,
      image: schema.user.image,
      name: schema.user.name,
    })
    .from(schema.user)
    .orderBy(asc(schema.user.createdAt));

  const access = await Promise.all(users.map((user) => allowed(user)));

  return users.filter((_, index) => access[index]);
}

export async function listPeople() {
  const [users, members] = await Promise.all([
    joined(),
    db.select().from(table).orderBy(asc(table.createdAt)),
  ]);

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
      .map(({ email, image, name }) => ({
        admin: isAdmin({ email }),
        email,
        image,
        name,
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
