import { schema } from '@lab/db';
import { and, asc, desc, eq, isNotNull, notExists, or, sql } from 'drizzle-orm';
import { HTTPException } from 'hono/http-exception';

import { accessTurn } from '../account/access';
import { passwordLink, passwordsOn, removeLink } from '../account/passwords';
import { roster, sameAddress } from '../account/roster';
import { db } from '../core/db';
import { memberLimit } from '../core/policy';
import { isAdmin } from '../core/standing';
import { found } from '../http/found';
import { flushUsage } from '../usage/events';
import { monthSpends } from '../usage/spend';
import { letBackIn } from './access';
import { deletionDate } from './removal';

const table = schema.workspaceMember;

async function joined() {
  const people = await roster(schema.user.createdAt);

  return people.filter(({ access }) => access !== 'uninvited');
}

export async function listPeople() {
  await flushUsage();

  const [users, members, spends] = await Promise.all([
    joined(),
    db
      .select()
      .from(table)
      .where(eq(table.allowedByServer, false))
      .orderBy(asc(table.createdAt)),
    monthSpends(),
  ]);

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
      .map(({ access, email, id, image, member, name }) => ({
        admin: isAdmin({ email }),
        email,
        id,
        image,
        limit: isAdmin({ email }) ? null : memberLimit(member?.monthlyLimit),
        name,
        spent: spends.get(id) ?? 0,
        suspended: access === 'suspended',
      }))
      .toSorted((a, b) => Number(b.admin) - Number(a.admin)),
    removed: users.flatMap(({ access, email, id, image, member, name }) => {
      const removedAt = member?.removedAt;

      return access === 'removed' && removedAt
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

export async function personId(
  person: string,
  { removed = false }: { removed?: boolean } = {}
) {
  if (!person.includes('@')) {
    return person;
  }

  const people = await joined();

  return found(
    people.find(
      ({ access, email }) =>
        email.toLowerCase() === person.toLowerCase() &&
        (removed || access !== 'removed')
    ),
    'Person not found'
  ).id;
}

export async function cancelInviteFor(email: string) {
  const { invites } = await listPeople();

  const pendingInvite = invites.find(
    (candidate) => candidate.email === email.toLowerCase()
  );

  if (!pendingInvite) {
    return false;
  }

  await cancelInvite(pendingInvite.id);

  return true;
}

function accountWith(email: string) {
  return db
    .select({ id: schema.user.id })
    .from(schema.user)
    .where(and(sameAddress(email), eq(schema.user.emailVerified, true)))
    .orderBy(desc(eq(schema.user.email, email)))
    .limit(1);
}

async function saveInvite(invitedBy: string, email: string) {
  const userId = sql`(${accountWith(email)})`;

  const added = await db
    .insert(table)
    .values({ email, invitedBy, userId })
    .onConflictDoNothing()
    .returning({ id: table.id });

  if (added.length > 0) {
    return;
  }

  const [member] = await db
    .update(table)
    .set({
      allowedByServer: false,
      invitedBy,
      removedAt: null,
      suspendedAt: null,
      userId,
    })
    .where(
      and(
        eq(table.email, email),
        or(isNotNull(table.removedAt), eq(table.allowedByServer, true))
      )
    )
    .returning({ id: table.id });

  if (!member) {
    throw new HTTPException(409, { message: 'They’re already invited' });
  }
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

  const [account] = await accountWith(email);

  const save = () => saveInvite(invitedBy, email);

  await (account ? letBackIn(account.id, save) : save());
}

export function signInLink(email: string) {
  return accessTurn(email, async () => {
    const { invites, people } = await listPeople();

    const person = people.find(
      (candidate) => candidate.email.toLowerCase() === email
    );

    const invited = invites.some((candidate) => candidate.email === email);

    if (!passwordsOn() || (!invited && (!person || person.suspended))) {
      throw new HTTPException(404, { message: 'Person not found' });
    }

    return passwordLink(email);
  });
}

function pending(id: number) {
  return and(
    eq(table.id, id),
    notExists(
      db
        .select({ id: schema.user.id })
        .from(schema.user)
        .where(sql`lower(${schema.user.email}) = ${table.email}`)
    )
  );
}

export async function cancelInvite(id: number) {
  const [invited] = await db
    .select({ email: table.email })
    .from(table)
    .where(pending(id));

  const { email } = found(invited, 'Invite not found');

  await accessTurn(email, () =>
    db.transaction(async (tx) => {
      const [cancelled] = await tx
        .delete(table)
        .where(pending(id))
        .returning({ id: table.id });

      found(cancelled, 'Invite not found');

      await removeLink(tx, email);
    })
  );
}
