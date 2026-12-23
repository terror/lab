import { onNative, tellPhone } from '@/lib/native';

import { authClient } from './auth';

const SCHEME = 'com.scalzulli.lab.desktop';

function encode(bytes: Uint8Array) {
  return btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '');
}

async function pair() {
  const verifier = encode(crypto.getRandomValues(new Uint8Array(32)));

  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(verifier)
  );

  return { challenge: encode(new Uint8Array(digest)), verifier };
}

export async function askBrowser() {
  const { challenge, verifier } = await pair();

  const url = new URL('/desktop', window.location.origin);

  url.searchParams.set('challenge', challenge);

  window.open(url, '_blank');

  return verifier;
}

export async function offerHandoff(challenge: string) {
  const { data } = await authClient.$fetch<{ token: string }>(
    '/handoff/offer',
    { body: { challenge }, method: 'POST' }
  );

  if (!data) {
    throw new Error('Couldn’t open Lab. Try again.');
  }

  return `${SCHEME}://signed-in?token=${data.token}`;
}

export async function acceptHandoff(token: string, verifier: string) {
  const { error } = await authClient.$fetch('/handoff/accept', {
    body: { token, verifier },
    method: 'POST',
  });

  if (error) {
    throw new Error('Couldn’t sign in. Try again.');
  }

  authClient.$store.notify('$sessionSignal');
}

export async function signInFromPhone() {
  const { challenge, verifier } = await pair();

  const token = await new Promise<string>((resolve) => {
    const stop = onNative('lab:signed-in', (offered) => {
      stop();
      resolve(offered);
    });

    tellPhone({ challenge, type: 'sign-in' });
  });

  await acceptHandoff(token, verifier);

  return true;
}
