import { schema } from '@lab/db';
import { expect, spyOn, test } from 'bun:test';
import { eq } from 'drizzle-orm';

import { raw, upload } from '../../test/client';
import { type Person, join, leaveFirst, person } from '../../test/people';
import app from '../app';
import { db } from '../core/db';
import { env } from '../env';
import * as service from './service';

type Change = Partial<typeof schema.workspaceMember.$inferInsert>;

async function picture({ headers }: Person) {
  const body = new FormData();

  body.set('picture', new File(['foo'], 'foo.png', { type: 'image/png' }));

  const response = await app.request('/api/profile/picture', {
    body,
    headers,
    method: 'PUT',
  });

  const { image } = (await response.json()) as { image: string };

  return image.slice('/api'.length);
}

test('people who share only another workspace see each other’s picture and nothing else', async () => {
  const [owner, member, stranger] = await Promise.all([
    person(),
    person(),
    person(),
  ]);

  const path = await picture(owner);

  const { body } = await upload(owner.headers);

  await Promise.all([
    join(owner.id),
    join(member.id),
    leaveFirst(member.id),
    leaveFirst(stranger.id),
  ]);

  const answers = async ({ headers }: Person) => [
    await (await raw(headers, path)).text(),
    (await raw(headers, `/uploads/${body.id}`)).status,
    (await raw(headers, `${path}/thumbnail`)).status,
  ];

  const refused = [
    '{"error":"This account isn’t invited to Lab. Ask the admin for an invite."}',
    403,
    403,
  ];

  expect([
    await answers(member),
    await answers(stranger),
    await answers(owner),
  ]).toEqual([['foo', 403, 403], refused, ['foo', 200, 404]]);

  async function refuses(who: Person, change: Change) {
    const mine = eq(schema.workspaceMember.email, `${who.id}@bar.test`);

    await db.update(schema.workspaceMember).set(change).where(mine);

    expect(await answers(member)).toEqual(refused);

    await db
      .update(schema.workspaceMember)
      .set({ removedAt: null, suspendedAt: null })
      .where(mine);
  }

  async function unverified({ id }: Person) {
    const user = eq(schema.user.id, id);

    await db.update(schema.user).set({ emailVerified: false }).where(user);

    expect(await answers(member)).toEqual(refused);

    await db.update(schema.user).set({ emailVerified: true }).where(user);
  }

  for (const who of [owner, member]) {
    await refuses(who, { removedAt: new Date() });
    await refuses(who, { suspendedAt: new Date() });
    await unverified(who);
  }
});

test('the first workspace alone decides who sees its pictures', async () => {
  const [owner, former] = await Promise.all([person(), person()]);

  const path = await picture(owner);

  const looking = spyOn(service, 'readSharedPicture');

  const { status: active } = await raw(former.headers, path);

  const looked = looking.mock.calls.length;

  await db
    .update(schema.workspaceMember)
    .set({ allowedByServer: true })
    .where(eq(schema.workspaceMember.userId, former.id));

  env.LAB_ALLOWED_EMAILS = [];

  const { status: uninvited } = await raw(former.headers, path);

  expect({ active, looked, uninvited }).toEqual({
    active: 200,
    looked: 0,
    uninvited: 403,
  });
});
