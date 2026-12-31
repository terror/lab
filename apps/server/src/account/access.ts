import { schema } from '@lab/db';
import { and, eq } from 'drizzle-orm';

import { db } from '../core/db';
import { type Identity, standing } from '../core/standing';
import { inOrder } from '../core/turns';
import { LEGACY_PATH_WORKSPACE } from '../core/workspaces';

export const refusals = {
  removed: {
    error: 'removed',
    errorDescription:
      'You’re no longer part of Lab. Ask the admin if you want to come back.',
  },
  suspended: {
    error: 'suspended',
    errorDescription:
      'Your access to Lab is suspended. Ask the admin to restore it.',
  },
  uninvited: {
    error: 'not_allowed',
    errorDescription:
      'This account isn’t invited to Lab. Ask the admin for an invite.',
  },
};

export function accessTurn<T>(email: string, task: () => Promise<T>) {
  return inOrder(`access ${email.toLowerCase()}`, task);
}

export async function access(user: Identity) {
  const [member] = await db
    .select()
    .from(schema.workspaceMember)
    .where(
      and(
        eq(schema.workspaceMember.workspaceId, LEGACY_PATH_WORKSPACE),
        eq(schema.workspaceMember.email, user.email?.toLowerCase() ?? '')
      )
    );

  return standing(user, member);
}
