import { schema } from '@lab/db';
import { and, eq, sql } from 'drizzle-orm';
import type { AnyPgColumn } from 'drizzle-orm/pg-core';

import { db } from '../core/db';
import { standing } from '../core/standing';
import { LEGACY_PATH_WORKSPACE } from '../core/workspaces';

export async function roster(...order: AnyPgColumn[]) {
  const users = await db
    .select({
      email: schema.user.email,
      emailVerified: schema.user.emailVerified,
      id: schema.user.id,
      image: schema.user.image,
      member: schema.workspaceMember,
      name: schema.user.name,
    })
    .from(schema.user)
    .leftJoin(
      schema.workspaceMember,
      and(
        eq(schema.workspaceMember.workspaceId, LEGACY_PATH_WORKSPACE),
        eq(schema.workspaceMember.email, sql`lower(${schema.user.email})`)
      )
    )
    .orderBy(...order);

  return users.map((user) => ({
    ...user,
    access: standing(user, user.member),
  }));
}
