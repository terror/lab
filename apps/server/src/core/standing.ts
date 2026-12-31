import type { schema } from '@lab/db';

import { env } from '../env';
import { FIRST_WORKSPACE } from './workspaces';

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

export type Access = 'active' | 'removed' | 'suspended' | 'uninvited';

export type Identity = { email?: string | null; emailVerified?: boolean };

type Row = typeof schema.workspaceMember.$inferSelect;

type Membership = Pick<Row, 'allowedByServer' | 'removedAt' | 'suspendedAt'>;

export type Seat = {
  role: Row['role'];
  userId: string;
  workspaceId: number;
};

export type Payer = Pick<Seat, 'userId' | 'workspaceId'>;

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

export function roleIn(
  user: Identity,
  member: Pick<Row, 'role' | 'workspaceId'>
) {
  if (member.workspaceId !== FIRST_WORKSPACE) {
    return member.role;
  }

  return isAdmin(user) ? 'admin' : 'member';
}

export function seated(
  user: Identity,
  member: (Membership & Pick<Row, 'workspaceId'>) | null | undefined
): Access {
  if (!member) {
    return 'uninvited';
  }

  if (member.workspaceId === FIRST_WORKSPACE) {
    return standing(user, member);
  }

  if (user.emailVerified !== true) {
    return 'uninvited';
  }

  if (member.removedAt) {
    return 'removed';
  }

  return member.suspendedAt ? 'suspended' : 'active';
}
