import { schema } from '@lab/db';
import { SIGN_IN_REFUSALS, type SignInRefusal } from '@lab/protocol/sign-in';
import { APIError } from 'better-auth/api';
import { type SQL, eq } from 'drizzle-orm';

import { db } from '../core/db';
import { report } from '../core/report';
import { type Identity, memberStanding, standing } from '../core/standing';
import { inOrder } from '../core/turns';

function refusal(error: SignInRefusal) {
  return { error, errorDescription: SIGN_IN_REFUSALS[error] };
}

export const refusals = {
  removed: refusal('removed'),
  suspended: refusal('suspended'),
  uninvited: refusal('not_allowed'),
};

export function unfinished(error: unknown): never {
  report(error);

  throw new APIError('INTERNAL_SERVER_ERROR', {
    message: 'Couldn’t finish that. Try again.',
  });
}

export function accessTurn<T>(email: string, task: () => Promise<T>) {
  return inOrder(`access ${email.toLowerCase()}`, task);
}

async function membership(match: SQL) {
  const [member] = await db.select().from(schema.workspaceMember).where(match);

  return member;
}

export async function access(user: Identity) {
  const email = user.email?.toLowerCase() ?? '';

  return standing(
    user,
    await membership(eq(schema.workspaceMember.email, email))
  );
}

export async function accountAccess(user: Identity & { id: string }) {
  return memberStanding(
    user,
    await membership(eq(schema.workspaceMember.userId, user.id))
  );
}
