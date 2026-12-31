import { schema } from '@lab/db';
import { type SQL, and, eq, sql } from 'drizzle-orm';
import type { AnyPgColumn } from 'drizzle-orm/pg-core';

import { db } from '../core/db';
import { seated, standing } from '../core/standing';
import { LEGACY_PATH_WORKSPACE } from '../core/workspaces';

const table = schema.workspaceMember;

export function sameAddress(email: string) {
  return eq(sql`lower(${schema.user.email} collate "C")`, email);
}

function everyone(match: SQL, order: readonly AnyPgColumn[] = []) {
  return db
    .select({
      email: schema.user.email,
      emailVerified: schema.user.emailVerified,
      id: schema.user.id,
      image: schema.user.image,
      member: table,
      name: schema.user.name,
    })
    .from(schema.user)
    .leftJoin(table, and(eq(table.workspaceId, LEGACY_PATH_WORKSPACE), match))
    .orderBy(...order);
}

export async function roster(...order: AnyPgColumn[]) {
  const users = await everyone(eq(table.userId, schema.user.id), order);

  return users.map((user) => ({ ...user, access: seated(user, user.member) }));
}

export async function invited() {
  const users = await everyone(
    eq(table.email, sql`lower(${schema.user.email})`)
  );

  return users.map((user) => ({
    ...user,
    access: standing(user, user.member),
  }));
}
