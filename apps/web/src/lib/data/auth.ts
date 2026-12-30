import {
  type QueryClient,
  useMutation,
  useQueryClient,
} from '@tanstack/react-query';
import { createAuthClient } from 'better-auth/react';

import { leaveAccount } from './account';

export const authClient = createAuthClient({
  fetchOptions: { customFetchImpl: (input, init) => window.fetch(input, init) },
});

export function watchSession() {
  return authClient.$store.atoms.session?.listen(() => undefined);
}

export function refreshSession() {
  authClient.$store.notify('$sessionSignal');
}

export async function signOut(queryClient: QueryClient) {
  const result = await authClient.signOut().catch(() => undefined);

  if (!result || result.error) {
    throw new Error('Couldn’t sign out. Check your connection and try again.');
  }

  leaveAccount(queryClient);
}

export function useSignOut() {
  const queryClient = useQueryClient();

  return useMutation({ mutationFn: () => signOut(queryClient) });
}

export type User = typeof authClient.$Infer.Session.user;

export function useUserId() {
  const user = authClient.useSession().data?.user;

  return user?.id;
}

export function useUser(): User {
  const user = authClient.useSession().data?.user;

  if (!user) {
    throw new Error('`useUser` must be used inside a signed-in route');
  }

  return user;
}
