import { schema } from '@lab/db';
import { afterEach, beforeEach, expect, spyOn, test } from 'bun:test';
import { eq } from 'drizzle-orm';

import { idOf, signIn, signInAdmin } from '../../test/auth';
import { call } from '../../test/client';
import { access, accessTurn } from '../account/access';
import { db } from '../core/db';
import * as engine from '../core/harness';
import { env } from '../env';
import * as sandbox from '../sandbox/service';
import * as schedules from '../schedules/service';
import { eraseDue, eraseSelf } from './removal';

const DAY_MS = 86_400_000;

async function join(email: string) {
  await db.insert(schema.workspaceMember).values({ email });

  const headers = await signIn({ email, emailVerified: true });

  return { headers, id: await idOf(headers) };
}

async function exists(id: string) {
  return (await db.$count(schema.user, eq(schema.user.id, id))) > 0;
}

async function signUpAgain(email: string) {
  const person = { email, emailVerified: true };

  const headers = await signIn(person);

  return [
    await access(person),
    (await call(headers, 'GET', '/conversations')).status,
  ] as const;
}

function names(entries: { email: string }[]) {
  return entries.map(({ email }) => email);
}

beforeEach(() => {
  env.LAB_ALLOWED_EMAILS = [];
});

afterEach(async () => {
  await db.delete(schema.workspaceMember);
});

test('deleting someone who was removed spares an address that only looks the same', async () => {
  const { id } = await join('bar@removed.com');

  await db
    .update(schema.user)
    .set({ email: '\u212Aate@removed.com' })
    .where(eq(schema.user.id, id));

  await db.insert(schema.workspaceMember).values({
    email: 'kate@removed.com',
    removedAt: new Date(0),
  });

  await eraseDue();

  expect(await exists(id)).toBe(true);
});

test('someone removed is locked out, can be restored, and is deleted after 30 days', async () => {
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

test('undoing a removal keeps a suspension', async () => {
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

test('only someone removed can be deleted right away', async () => {
  const admin = await signInAdmin();

  const { id } = await join('bar@removed.com');

  const early = await call(admin, 'DELETE', `/people/${id}`);

  await call(admin, 'PATCH', `/people/${id}`, { removed: true });

  const { status } = await call(admin, 'DELETE', `/people/${id}`);

  expect({ early, erased: !(await exists(id)), status }).toEqual({
    early: { body: { error: 'Remove this person first' }, status: 409 },
    erased: true,
    status: 200,
  });
});

test('someone allowed by the server stays out once removed, until invited again', async () => {
  const admin = await signInAdmin();

  const email = 'plugh@removed.com';

  const { id } = await join(email);

  env.LAB_ALLOWED_EMAILS = ['*'];

  await call(admin, 'PATCH', `/people/${id}`, { removed: true });
  await call(admin, 'DELETE', `/people/${id}`);

  const out = await access({ email, emailVerified: true });

  const { body } = await call(admin, 'GET', '/people');

  const again = await call(admin, 'POST', '/people/invites', { email });

  expect({
    again: [again.status, await signUpAgain(email)],
    invites: body.invites,
    out,
  }).toEqual({
    again: [201, ['active', 200]],
    invites: [],
    out: 'removed',
  });
});

test('people can leave, but the admin can’t leave, be removed or be deleted', async () => {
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
    deleted: 403,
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

test('someone who deletes their account is gone until invited again', async () => {
  const admin = await signInAdmin();

  const people = async () => {
    const {
      invites,
      people: listed,
      removed,
    } = (await call(admin, 'GET', '/people')).body;

    return [invites, listed, removed].map(names);
  };

  const before = await people();

  const erase = async (email: string, allowed: string[]) => {
    const { headers } = await join(email);

    env.LAB_ALLOWED_EMAILS = allowed;

    const { status } = await call(headers, 'DELETE', '/profile');

    const standing = await access({ email, emailVerified: true });

    const after = [status, standing, await people()];

    await call(admin, 'POST', '/people/invites', { email });

    const invited = await signUpAgain(email);

    await db
      .delete(schema.workspaceMember)
      .where(eq(schema.workspaceMember.email, email));

    return [...after, ...invited];
  };

  expect([
    await erase('foo@erased.com', []),
    await erase('bar@erased.com', ['bar@erased.com']),
  ]).toEqual([
    [204, 'uninvited', before, 'active', 200],
    [204, 'removed', before, 'active', 200],
  ]);
});

test('deleting an account the server allows does not invite it', async () => {
  const email = 'fred@enrolled.com';

  const { id } = await join(email);

  env.LAB_ALLOWED_EMAILS = ['*@enrolled.com'];

  await eraseSelf({ email, id });

  const rows = await db.select().from(schema.workspaceMember);

  expect(
    rows.map(({ allowedByServer, removedAt }) => ({
      allowedByServer,
      removed: removedAt !== null,
    }))
  ).toEqual([{ allowedByServer: true, removed: true }]);
});

test('someone can be suspended while their account is being deleted', async () => {
  const admin = await signInAdmin();

  const { headers, id } = await join('baz@removed.com');

  const suspended = new Array<unknown>();

  spyOn(engine, 'abortChats').mockImplementationOnce(async () => {
    const { status } = await Promise.race([
      call(admin, 'PATCH', `/people/${id}`, { suspended: true }),
      Bun.sleep(1_000).then(() => ({ status: 'waiting' })),
    ]);

    suspended.push(status);
  });

  const deleted = await call(headers, 'DELETE', '/profile');

  expect({
    deleted: deleted.status,
    left: await exists(id),
    suspended,
  }).toEqual({ deleted: 204, left: false, suspended: [200] });
});

test('someone can’t be restored once Lab is deleting them, and can if that fails', async () => {
  const admin = await signInAdmin();

  const { id } = await join('garply@removed.com');

  const restore = () =>
    call(admin, 'PATCH', `/people/${id}`, { removed: false });

  const during = new Array<unknown>();

  const erase = async (fails: boolean) => {
    await call(admin, 'PATCH', `/people/${id}`, { removed: true });

    spyOn(engine, 'abortChats').mockImplementationOnce(async () => {
      during.push(await restore());

      if (fails) {
        throw new Error('bar');
      }
    });

    return [
      (await call(admin, 'DELETE', `/people/${id}`)).status,
      (await restore()).status,
      await exists(id),
    ];
  };

  const refused = {
    body: { error: 'Lab is already deleting this person' },
    status: 409,
  };

  expect([await erase(true), await erase(false), during]).toEqual([
    [500, 200, true],
    [200, 404, false],
    [refused, refused],
  ]);
});

test('someone being restored as Lab goes to delete them keeps everything', async () => {
  const admin = await signInAdmin();

  const { id } = await join('waldo@removed.com');

  await call(admin, 'PATCH', `/people/${id}`, { removed: true });

  const destroyed = spyOn(sandbox, 'destroyComputer');

  destroyed.mockClear();

  const late = new Array<ReturnType<typeof call>>();

  spyOn(schedules, 'skipMissedRuns').mockImplementationOnce(async () => {
    late.push(call(admin, 'DELETE', `/people/${id}`));

    await Bun.sleep(100);
  });

  const { status } = await call(admin, 'PATCH', `/people/${id}`, {
    removed: false,
  });

  expect([
    status,
    await Promise.all(late),
    await exists(id),
    destroyed.mock.calls,
  ]).toEqual([
    200,
    [{ body: { error: 'Remove this person first' }, status: 409 }],
    true,
    [],
  ]);
});

test('someone can’t be restored while Lab deletes an account that shares their access', async () => {
  const admin = await signInAdmin();

  const email = 'fred@removed.com';

  const first = await join(email);

  await db
    .update(schema.user)
    .set({ email: 'Fred@removed.com' })
    .where(eq(schema.user.id, first.id));

  const second = await idOf(await signIn({ email, emailVerified: true }));

  await call(admin, 'PATCH', `/people/${second}`, { removed: true });

  const restored = new Array<number>();

  spyOn(engine, 'abortChats').mockImplementationOnce(async () => {
    const { status } = await call(admin, 'PATCH', `/people/${second}`, {
      removed: false,
    });

    restored.push(status);
  });

  await call(admin, 'DELETE', `/people/${first.id}`);

  expect([restored, await exists(first.id), await exists(second)]).toEqual([
    [409],
    false,
    true,
  ]);
});

test('changes made as an account is deleted don’t bring its person back', async () => {
  const admin = await signInAdmin();

  const email = 'late@removed.com';

  const { id } = await join(email);

  const { late } = await accessTurn(email, async () => {
    const pending = [{ suspended: true }, { limit: 5 }].map((change) =>
      call(admin, 'PATCH', `/people/${id}`, change)
    );

    await Bun.sleep(100);

    await db.delete(schema.user).where(eq(schema.user.id, id));
    await db
      .delete(schema.workspaceMember)
      .where(eq(schema.workspaceMember.email, email));

    return { late: pending };
  });

  const changed = (await Promise.all(late)).map(({ status }) => status);

  const invited = await call(admin, 'POST', '/people/invites', { email });

  expect({ changed, invited: invited.status }).toEqual({
    changed: [404, 404],
    invited: 201,
  });
});
