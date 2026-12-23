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

export async function signOut(queryClient: QueryClient) {
  await authClient.signOut().catch(() => undefined);

  queryClient.clear();
}
