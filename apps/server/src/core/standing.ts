import { schema } from '@lab/db';
import { sql } from 'drizzle-orm';

import { env } from '../env';

export function address(email: typeof schema.user.email | string) {
  return sql<string>`lower(${email} collate "C")`;
}

export const accountAddress = address(schema.user.email);

export function isAdmin({ email }: { email?: string | null }) {
  return email?.toLowerCase() === env.LAB_ADMIN_EMAIL.toLowerCase();
}

export function emailAllowed(email: string, patterns: readonly string[]) {
  const lower = email.toLowerCase();

  return patterns.some(
    (pattern) =>
      pattern === '*' ||
      pattern === lower ||
      (pattern.startsWith('*@') && lower.endsWith(pattern.slice(1)))
  );
}

type Access = 'active' | 'removed' | 'suspended' | 'uninvited';

export type Identity = { email?: string | null; emailVerified?: boolean };

type Membership = Pick<
  typeof schema.workspaceMember.$inferSelect,
  'allowedByServer' | 'removedAt' | 'suspendedAt'
>;

export function standing(
  { email, emailVerified }: Identity,
  member: Membership | null | undefined
): Access {
  if (emailVerified !== true || typeof email !== 'string') {
    return 'uninvited';
  }

  if (isAdmin({ email })) {
    return 'active';
  }

  if (member?.removedAt) {
    return 'removed';
  }

  if (member?.suspendedAt) {
    return 'suspended';
  }

  const invited = member?.allowedByServer === false;

  return invited || emailAllowed(email, env.LAB_ALLOWED_EMAILS)
    ? 'active'
    : 'uninvited';
}
