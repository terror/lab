import { schema } from '@lab/db';
import { expect, spyOn, test } from 'bun:test';
import { eq } from 'drizzle-orm';

import { signIn, signInAdmin } from '../../test/auth';
import { call } from '../../test/client';
import { allowed } from '../account/auth';
import { db } from '../core/db';
import { env } from '../env';
import { inviteEmail } from './email';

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

test('invites are emailed when email is set up', async () => {
  const admin = await signInAdmin();

  const statuses = [200, 500, 200];

  const fetch = spyOn(globalThis, 'fetch').mockImplementation(
    (async () =>
      new Response(null, {
        status: statuses.shift(),
      })) as unknown as typeof globalThis.fetch
  );

  const send = async (email: string, options = {}) => {
    const { body } = await call(admin, 'POST', '/people/invites', {
      email,
      ...options,
    });

    return { canEmail: body.canEmail, emailed: body.emailed };
  };

  const off = await send('foo@qux.com');

  env.LAB_EMAIL_FROM = 'lab@qux.com';
  env.RESEND_API_KEY = 'foo';

  try {
    const sent = await send('bar@qux.com');
    const failed = await send('baz@qux.com');
    const quiet = await send('bob@qux.com', { send: false });

    const { body } = await call(admin, 'GET', '/people');

    const { id } = body.invites.find(
      ({ email }: { email: string }) => email === 'baz@qux.com'
    );

    const resent = await call(admin, 'POST', `/people/invites/${id}/email`);

    const requests = fetch.mock.calls.map(([url, init]) => {
      const { from, to } = JSON.parse(
        typeof init?.body === 'string' ? init.body : '{}'
      );

      return { from, to, url };
    });

    expect({
      failed,
      off,
      quiet,
      requests,
      resent: resent.status,
      sent,
    }).toEqual({
      failed: { canEmail: true, emailed: false },
      off: { canEmail: false, emailed: false },
      quiet: { canEmail: true, emailed: false },
      requests: ['bar@qux.com', 'baz@qux.com', 'baz@qux.com'].map((to) => ({
        from: 'Lab <lab@qux.com>',
        to,
        url: 'https://api.resend.com/emails',
      })),
      resent: 204,
      sent: { canEmail: true, emailed: true },
    });
  } finally {
    env.LAB_EMAIL_FROM = undefined;
    env.RESEND_API_KEY = undefined;

    fetch.mockRestore();

    await db.delete(schema.workspaceMember);
  }
});

test('names are escaped in the invite email', async () => {
  const { html, subject } = await inviteEmail('<b>Foo</b>', 'foo@bar.com');

  expect([
    subject,
    html.includes('<b>Foo'),
    html.includes('&lt;b&gt;Foo'),
  ]).toEqual(['<b>Foo</b> invited you to Lab', false, true]);
});
