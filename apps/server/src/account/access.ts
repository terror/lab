import { schema } from '@lab/db';
import { SIGN_IN_REFUSALS, type SignInRefusal } from '@lab/protocol/sign-in';
import { and, eq } from 'drizzle-orm';

import { db } from '../core/db';
import { type Identity, standing } from '../core/standing';
import { inOrder } from '../core/turns';
import { LEGACY_PATH_WORKSPACE } from '../core/workspaces';

function refusal(error: SignInRefusal) {
  return { error, errorDescription: SIGN_IN_REFUSALS[error] };
}

export const refusals = {
  removed: refusal('removed'),
  suspended: refusal('suspended'),
  uninvited: refusal('not_allowed'),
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
