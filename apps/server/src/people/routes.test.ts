import { schema } from '@lab/db';
import { expect, test } from 'bun:test';
import { eq } from 'drizzle-orm';

import { signIn, signInAdmin } from '../../test/auth';
import { call } from '../../test/client';
import { allowed } from '../account/auth';
import { db } from '../core/db';
import { env } from '../env';

async function invitesOnly(run: () => Promise<void>) {
  const patterns = env.LAB_ALLOWED_EMAILS;

  env.LAB_ALLOWED_EMAILS = [];

  try {
    await run();
  } finally {
    env.LAB_ALLOWED_EMAILS = patterns;
  }
}

test('an invited address can join, and canceling the invite closes the door', async () => {
  await invitesOnly(async () => {
    const admin = await signInAdmin();

    const person = { email: 'foo@bar.com', emailVerified: true };

    const before = await allowed(person);

    const invited = await call(admin, 'POST', '/people/invites', {
      email: ' FOO@bar.com ',
    });

    const [pending] = invited.body.invites;

    const during = [
      await allowed(person),
      await allowed({ ...person, emailVerified: false }),
    ];

    const again = await call(admin, 'POST', '/people/invites', {
      email: 'foo@bar.com',
    });

    const canceled = await call(
      admin,
      'DELETE',
      `/people/invites/${pending.id}`
    );

    expect({
      after: await allowed(person),
      again,
      before,
      canceled: canceled.body.invites,
      during,
      invited: [invited.status, pending.email],
    }).toEqual({
      after: false,
      again: { body: { error: 'They’re already invited' }, status: 409 },
      before: false,
      canceled: [],
      during: [true, false],
      invited: [201, 'foo@bar.com'],
    });
  });
});

test('someone who joined is listed as a person, not an invite', async () => {
  await invitesOnly(async () => {
    const admin = await signInAdmin();

    const { body } = await call(admin, 'POST', '/people/invites', {
      email: 'baz@bar.com',
    });

    const [{ id }] = body.invites;

    const headers = await signIn({ email: 'baz@bar.com', emailVerified: true });

    const { body: listed } = await call(admin, 'GET', '/people');

    const canceled = await call(admin, 'DELETE', `/people/invites/${id}`);

    const again = await call(admin, 'POST', '/people/invites', {
      email: 'baz@bar.com',
    });

    const chats = await call(headers, 'GET', '/conversations');

    await db
      .delete(schema.workspaceMember)
      .where(eq(schema.workspaceMember.id, id));

    expect({
      again,
      canceled,
      chats: chats.status,
      invites: listed.invites,
      people: listed.people.map(
        ({ admin: first, email }: { admin: boolean; email: string }) => [
          email,
          first,
        ]
      ),
    }).toEqual({
      again: { body: { error: 'They already use Lab' }, status: 409 },
      canceled: { body: { error: 'Invite not found' }, status: 404 },
      chats: 200,
      invites: [],
      people: [
        [env.LAB_ADMIN_EMAIL, true],
        ['baz@bar.com', false],
      ],
    });
  });
});
