import { queryOptions } from '@tanstack/react-query';
import { z } from 'zod';

import { authClient } from './auth';
import { call, client } from './client';

export const signInQueryOptions = queryOptions({
  queryKey: ['sign-in'],
  queryFn: ({ signal }) =>
    call(client['sign-in'].$get(undefined, { init: { signal } })),
  retry: false,
  staleTime: Infinity,
});

const refused = new Set([400, 401, 403, 429]);

class Refusal extends Error {}

export function refusal(error: Error | null) {
  return error instanceof Refusal ? error.message : undefined;
}

export const refusalShown = {
  shown: (error: Error) => error instanceof Refusal,
};

function failure(
  { message, status }: { message?: string; status: number },
  fallback: string
) {
  return refused.has(status)
    ? new Refusal(message ?? fallback)
    : new Error(fallback);
}

export async function signInWithPassword(credentials: {
  email: string;
  password: string;
}) {
  const { error } = await authClient.signIn.email(credentials);

  if (error?.status === 401) {
    throw new Refusal('That email and password don’t match.');
  }

  if (error) {
    throw failure(error, 'Couldn’t sign in. Try again.');
  }
}

const linkSchema = z.object({ email: z.string(), name: z.string().nullable() });

export function passwordLinkQueryOptions(token: string) {
  return queryOptions({
    queryKey: ['password-link', token],
    queryFn: async () => {
      const { data, error } = await authClient.$fetch('/password/link', {
        body: { token },
        method: 'POST',
      });

      if (error) {
        throw failure(error, 'Couldn’t open this link. Try again.');
      }

      return linkSchema.parse(data);
    },
    refetchOnWindowFocus: false,
    retry: false,
    staleTime: Infinity,
  });
}

export async function choosePassword(choice: {
  name: string;
  password: string;
  token: string;
}) {
  const { error } = await authClient.$fetch('/password/set', {
    body: choice,
    method: 'POST',
  });

  if (error) {
    throw failure(error, 'Couldn’t save your password. Try again.');
  }
}
