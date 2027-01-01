import { schema } from '@lab/db';
import { and, eq } from 'drizzle-orm';

import { access } from '../account/access';
import { db } from '../core/db';
import { report } from '../core/report';
import { accountAddress } from '../core/standing';
import { pruneUploads } from '../files/storage';

export async function inviter(userId: string) {
  const { user, workspaceMember } = schema;

  const [person] = await db
    .select({
      email: user.email,
      emailVerified: user.emailVerified,
      image: user.image,
      name: user.name,
    })
    .from(workspaceMember)
    .innerJoin(user, eq(user.id, workspaceMember.invitedBy))
    .where(
      and(
        eq(workspaceMember.allowedByServer, false),
        eq(
          workspaceMember.email,
          db
            .select({ email: accountAddress })
            .from(user)
            .where(eq(user.id, userId))
        )
      )
    );

  if (!person || (await access(person)) !== 'active') {
    return null;
  }

  return { image: person.image, name: person.name };
}

export async function rename(userId: string, name: string) {
  await db.update(schema.user).set({ name }).where(eq(schema.user.id, userId));
}

export async function setPicture(userId: string, image: string | null) {
  await db.update(schema.user).set({ image }).where(eq(schema.user.id, userId));

  void pruneUploads(userId).catch(report);
}
