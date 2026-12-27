import { expoClient } from '@better-auth/expo/client';
import type { QueryClient } from '@tanstack/react-query';
import { createAuthClient } from 'better-auth/react';
import * as SecureStore from 'expo-secure-store';

const address = process.env.EXPO_PUBLIC_LAB_ORIGIN;

if (!address) {
  throw new Error('Set `EXPO_PUBLIC_LAB_ORIGIN` to the Lab server origin');
}

export const origin = new URL(address).origin;

export const authClient = createAuthClient({
  baseURL: origin,
  plugins: [expoClient({ storage: SecureStore, storagePrefix: 'lab' })],
});

export async function shareSession(challenge: string) {
  const { data, error } = await authClient.$fetch<{ token: string }>(
    '/handoff/offer',
    { body: { challenge, share: true }, method: 'POST' }
  );

  if (error?.status === 401) {
    authClient.$store.notify('$sessionSignal');
  }

  if (!data) {
    throw new Error('Couldn’t load Lab');
  }

  return data.token;
}

async function revokeSession() {
  const { data, error } = await authClient.getSession();

  if (!data) {
    return !error;
  }

  const revoked = await authClient.revokeSession({
    token: data.session.token,
  });

  return !revoked.error;
}

let account: string | undefined;

export function enterAccount(id: string, queryClient: QueryClient) {
  if (account !== undefined && account !== id) {
    queryClient.clear();
  }

  account = id;
}

export async function signIn() {
  const result = await authClient.signIn
    .social({ callbackURL: '/', provider: 'google' })
    .catch(() => undefined);

  if (!result || result.error) {
    throw new Error('Couldn’t sign in. Check your connection and try again.');
  }
}

export async function signOut(queryClient: QueryClient) {
  if (!(await revokeSession().catch(() => false))) {
    throw new Error('Couldn’t sign out. Check your connection and try again.');
  }

  await authClient.signOut().catch(() => undefined);

  queryClient.clear();
}
