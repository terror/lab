import { schema } from '@lab/db';
import { SIGN_IN_REFUSALS, type SignInRefusal } from '@lab/protocol/sign-in';
import { APIError } from 'better-auth/api';
import { eq } from 'drizzle-orm';

import { db } from '../core/db';
import { report } from '../core/report';
import { type Identity, address, standing } from '../core/standing';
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

export async function access(user: Identity) {
  const [member] = await db
    .select()
    .from(schema.workspaceMember)
    .where(eq(schema.workspaceMember.email, address(user.email ?? '')));

  return standing(user, member);
}
