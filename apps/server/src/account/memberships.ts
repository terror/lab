import { schema } from '@lab/db';
import { and, eq, isNull, ne, sql } from 'drizzle-orm';

import { type Transaction, db } from '../core/db';
import { report } from '../core/report';
import { standing } from '../core/standing';
import { LEGACY_PATH_WORKSPACE } from '../core/workspaces';
import { env } from '../env';
import { invited, roster } from './roster';

const table = schema.workspaceMember;

const here = eq(table.workspaceId, LEGACY_PATH_WORKSPACE);

const TRIES = 5;

const PAUSE_MS = 2_000;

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

export async function saveMember(person: Person, change?: Change) {
  await db.transaction(async (tx) => {
    await tx
      .insert(table)
      .values({
        allowedByServer: true,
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
  await saveMember(person);
  await resetAdmins();
}

type Standing = Awaited<ReturnType<typeof invited>>[number];

async function settle({ access, email, id, member }: Standing) {
  if (access === 'active') {
    await saveMember({ email, id });
  } else if (
    member?.monthlyLimit === null &&
    standing({ email, emailVerified: true }, member) === 'uninvited'
  ) {
    await db
      .delete(table)
      .where(
        and(
          eq(table.id, member.id),
          eq(table.allowedByServer, true),
          isNull(table.monthlyLimit),
          isNull(table.removedAt),
          isNull(table.suspendedAt)
        )
      );
  } else {
    await db.transaction((tx) => link(tx, { email, id }));
  }
}

export async function enrolEveryone() {
  const failures = new Array<unknown>();

  for (const person of await invited()) {
    await settle(person).catch((error) => failures.push(error));
  }

  await resetAdmins();

  if (failures.length > 0) {
    throw failures[0];
  }
}

async function enrolled(tries = TRIES) {
  try {
    await enrolEveryone();
  } catch (error) {
    if (tries === 1) {
      throw error;
    }

    await Bun.sleep(PAUSE_MS);
    await enrolled(tries - 1);
  }
}

function active(people: readonly { access: string; id: string }[]) {
  return new Set(
    people.filter(({ access }) => access === 'active').map(({ id }) => id)
  );
}

export async function seatEveryone() {
  await enrolled().catch(report);

  const expected = active(await invited());

  const { size } = expected.difference(active(await roster()));

  if (size > 0) {
    report(
      new Error(
        `${size} ${size === 1 ? 'person' : 'people'} should have access to Lab but can’t use it. Restart Lab. If that doesn’t help, ask anyone Lab says isn’t invited to sign out and in again.`
      )
    );
  }
}
