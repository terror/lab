import { drizzleAdapter } from '@better-auth/drizzle-adapter';
import { schema } from '@lab/db';
import { betterAuth } from 'better-auth';
import { testUtils } from 'better-auth/plugins';
import { eq } from 'drizzle-orm';

import { access } from '../src/account/access';
import { saveMember } from '../src/account/memberships';
import { db } from '../src/core/db';
import { env } from '../src/env';
import { call } from './client';

const auth = betterAuth({
  baseURL: env.LAB_ORIGIN,
  basePath: '/api/auth',
  database: drizzleAdapter(db, { provider: 'pg', schema }),
  plugins: [testUtils()],
  secret: env.BETTER_AUTH_SECRET,
});

async function headersOf(user: {
  email: string;
  emailVerified: boolean;
  id: string;
}) {
  if ((await access(user)) === 'active') {
    await saveMember(user);
  }

  const { test } = await auth.$context;

  return test.getAuthHeaders({ userId: user.id });
}

export async function idOf(headers: Headers): Promise<string> {
  const { body } = await call(headers, 'GET', '/auth/get-session');

  return body.user.id;
}

export async function signIn(
  user: { email?: string; emailVerified: boolean } = { emailVerified: true }
) {
  const { test } = await auth.$context;

  return headersOf(await test.saveUser(test.createUser(user)));
}

export async function signInAdmin() {
  const { test } = await auth.$context;

  const [existing] = await db
    .select()
    .from(schema.user)
    .where(eq(schema.user.email, env.LAB_ADMIN_EMAIL));

  return headersOf(
    existing ??
      (await test.saveUser(
        test.createUser({ email: env.LAB_ADMIN_EMAIL, emailVerified: true })
      ))
  );
}
