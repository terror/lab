import { makeSignature } from 'better-auth/crypto';

import { env } from '../env';
import { auth } from './auth';

export async function terminalSession() {
  const { authCookies, internalAdapter, secret } = await auth.$context;

  const known = await internalAdapter.findUserByEmail(
    env.LAB_ADMIN_EMAIL.toLowerCase()
  );

  if (!known) {
    throw new Error(
      'Set up your account first. Run `./lab people link` for a link to do it.'
    );
  }

  const { token } = await internalAdapter.createSession(known.user.id, true);

  const signature = await makeSignature(token, secret);

  return {
    cookie: `${authCookies.sessionToken.name}=${token}.${signature}`,
    end: () => internalAdapter.deleteSession(token),
  };
}
