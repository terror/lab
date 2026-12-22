import { schema } from '@lab/db';
import { expect, test } from 'bun:test';
import { eq } from 'drizzle-orm';

import { signIn, signInAdmin } from '../../test/auth';
import { call } from '../../test/client';
import { access } from '../account/auth';
import { db } from '../core/db';
import { env } from '../env';
import { eraseDue } from './removal';

const DAY_MS = 86_400_000;

async function join(email: string) {
  await db.insert(schema.workspaceMember).values({ email });

  const headers = await signIn({ email, emailVerified: true });

  const [user] = await db
    .select({ id: schema.user.id })
    .from(schema.user)
    .where(eq(schema.user.email, email));

  return { headers, id: user?.id ?? '' };
}

async function exists(id: string) {
  return (await db.$count(schema.user, eq(schema.user.id, id))) > 0;
}

function names(entries: { email: string }[]) {
  return entries.map(({ email }) => email);
}

async function invitesOnly(run: () => Promise<void>) {
  const patterns = env.LAB_ALLOWED_EMAILS;

  env.LAB_ALLOWED_EMAILS = [];

  try {
    await run();
  } finally {
    env.LAB_ALLOWED_EMAILS = patterns;

    await db.delete(schema.workspaceMember);
  }
}

test('someone removed is locked out, can be restored, and is deleted after 30 days', async () => {
  await invitesOnly(async () => {
    const admin = await signInAdmin();

    const email = 'foo@removed.com';

    const { headers, id } = await join(email);

    const standing = () => access({ email, emailVerified: true });

    const removed = await call(admin, 'PATCH', `/people/${id}`, {
      removed: true,
    });

    const [listed] = removed.body.removed;

    const during = {
      access: await standing(),
      chats: (await call(headers, 'GET', '/conversations')).status,
      days: Math.round((Date.parse(listed.deletesAt) - Date.now()) / DAY_MS),
      email: listed.email,
      invited: await call(admin, 'POST', '/people/invites', { email }),
      people: names(removed.body.people).includes(email),
    };

    const restored = await call(admin, 'PATCH', `/people/${id}`, {
      removed: false,
    });

    const back = [await standing(), restored.body.removed];

    await eraseDue(new Date(Date.now() + 31 * DAY_MS));

    const spared = await exists(id);

    await call(admin, 'PATCH', `/people/${id}`, { removed: true });

    await eraseDue(new Date(Date.now() + 29 * DAY_MS));

    const kept = await exists(id);

    await eraseDue(new Date(Date.now() + 31 * DAY_MS));

    expect({
      back,
      during,
      erased: !(await exists(id)),
      gone: await standing(),
      kept,
      spared,
    }).toEqual({
      back: ['active', []],
      during: {
        access: 'removed',
        chats: 401,
        days: 30,
        email,
        invited: {
          body: { error: 'They were removed. Restore their access instead.' },
          status: 409,
        },
        people: false,
      },
      erased: true,
      gone: 'uninvited',
      kept: true,
      spared: true,
    });
  });
});

test('undoing a removal keeps a suspension', async () => {
  await invitesOnly(async () => {
    const admin = await signInAdmin();

    const email = 'corge@removed.com';

    const { id } = await join(email);

    for (const change of [
      { suspended: true },
      { removed: true },
      { removed: false },
    ]) {
      await call(admin, 'PATCH', `/people/${id}`, change);
    }

    expect(await access({ email, emailVerified: true })).toBe('suspended');
  });
});

test('only someone removed can be deleted right away', async () => {
  await invitesOnly(async () => {
    const admin = await signInAdmin();

    const { id } = await join('bar@removed.com');

    const early = await call(admin, 'DELETE', `/people/${id}`);

    await call(admin, 'PATCH', `/people/${id}`, { removed: true });

    const { status } = await call(admin, 'DELETE', `/people/${id}`);

    expect({ early, erased: !(await exists(id)), status }).toEqual({
      early: { body: { error: 'Person not found' }, status: 404 },
      erased: true,
      status: 200,
    });
  });
});

test('someone allowed by the server stays out once removed, until invited again', async () => {
  await invitesOnly(async () => {
    const admin = await signInAdmin();

    const email = 'baz@removed.com';

    const { id } = await join(email);

    env.LAB_ALLOWED_EMAILS = ['*'];

    const standing = () => access({ email, emailVerified: true });

    await call(admin, 'PATCH', `/people/${id}`, { removed: true });
    await call(admin, 'DELETE', `/people/${id}`);

    const out = await standing();

    const { body } = await call(admin, 'GET', '/people');

    const again = await call(admin, 'POST', '/people/invites', { email });

    expect({
      again: [again.status, await standing()],
      invites: body.invites,
      out,
    }).toEqual({ again: [201, 'active'], invites: [], out: 'removed' });
  });
});

test('people can leave, but the admin can’t leave, be removed or be deleted', async () => {
  await invitesOnly(async () => {
    const admin = await signInAdmin();

    const { headers } = await join('qux@removed.com');

    const left = await call(headers, 'POST', '/profile/leave');

    const { body } = await call(admin, 'GET', '/people');

    const [{ id }] = body.people;

    await db
      .insert(schema.workspaceMember)
      .values({ email: env.LAB_ADMIN_EMAIL, removedAt: new Date(0) });

    await eraseDue();

    expect({
      deleted: (await call(admin, 'DELETE', `/people/${id}`)).status,
      left: left.status,
      leaving: await call(admin, 'POST', '/profile/leave'),
      out: names(body.removed),
      removing: await call(admin, 'PATCH', `/people/${id}`, { removed: true }),
      spared: await exists(id),
    }).toEqual({
      deleted: 404,
      left: 204,
      leaving: { body: { error: 'The admin can’t leave Lab' }, status: 403 },
      out: ['qux@removed.com'],
      removing: {
        body: { error: 'The admin can’t be removed' },
        status: 403,
      },
      spared: true,
    });
  });
});
