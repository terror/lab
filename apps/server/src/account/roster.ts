import { schema } from '@lab/db';
import { eq } from 'drizzle-orm';
import type { AnyPgColumn } from 'drizzle-orm/pg-core';

import { db } from '../core/db';
import { accountAddress, standing } from '../core/standing';

const table = schema.workspaceMember;

export async function roster(...order: AnyPgColumn[]) {
  const users = await db
    .select({
      email: schema.user.email,
      emailVerified: schema.user.emailVerified,
      id: schema.user.id,
      image: schema.user.image,
      member: table,
      name: schema.user.name,
    })
    .from(schema.user)
    .leftJoin(table, eq(accountAddress, table.email))
    .orderBy(...order);

  return users.map((user) => ({
    ...user,
    access: standing(user, user.member),
  }));
}
