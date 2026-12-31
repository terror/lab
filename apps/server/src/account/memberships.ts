import { schema } from '@lab/db';
import { and, eq, ne, sql } from 'drizzle-orm';

import { type Transaction, db } from '../core/db';
import { LEGACY_PATH_WORKSPACE } from '../core/workspaces';
import { env } from '../env';
import { roster } from './roster';

const table = schema.workspaceMember;

const here = eq(table.workspaceId, LEGACY_PATH_WORKSPACE);

type Person = { email: string; id: string };

type Change = Partial<
  Omit<typeof table.$inferInsert, 'email' | 'id' | 'userId' | 'workspaceId'>
>;

async function link(tx: Transaction, person: Person, change?: Change) {
  const email = person.email.toLowerCase();

  await tx
    .update(table)
    .set({ userId: null })
    .where(and(here, eq(table.userId, person.id), ne(table.email, email)));

  const verified = tx
    .select({ id: schema.user.id })
    .from(schema.user)
    .where(
      and(eq(schema.user.id, person.id), eq(schema.user.emailVerified, true))
    );

  await tx
    .update(table)
    .set({ ...change, userId: sql`coalesce((${verified}), ${table.userId})` })
    .where(and(here, eq(table.email, email)));
}

export async function saveMember(
  person: Person,
  added: Change,
  change?: Change
) {
  await db.transaction(async (tx) => {
    await tx
      .insert(table)
      .values({
        ...added,
        email: person.email.toLowerCase(),
        workspaceId: LEGACY_PATH_WORKSPACE,
      })
      .onConflictDoNothing();

    await link(tx, person, change);
  });
}

async function resetAdmins() {
  const role = sql<
    'admin' | 'member'
  >`case when ${table.email} = ${env.LAB_ADMIN_EMAIL.toLowerCase()} then 'admin' else 'member' end`;

  await db
    .update(table)
    .set({ role })
    .where(and(here, ne(table.role, role)));
}

export async function enrol(person: Person) {
  await saveMember(person, { allowedByServer: true });
  await resetAdmins();
}

export async function enrolEveryone() {
  for (const { access, email, id, member } of await roster()) {
    if (access === 'active') {
      await saveMember({ email, id }, { allowedByServer: true });
    } else if (access === 'uninvited' && member?.allowedByServer) {
      await db
        .delete(table)
        .where(and(eq(table.id, member.id), eq(table.allowedByServer, true)));
    } else if (member) {
      await db.transaction((tx) => link(tx, { email, id }));
    }
  }

  await resetAdmins();
}
