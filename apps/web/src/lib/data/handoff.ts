import { z } from 'zod';

import { authClient } from './auth';

const SCHEME = 'com.scalzulli.lab.desktop';

export function desktopLink(token: string) {
  return `${SCHEME}://signed-in?token=${token}`;
}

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

const offerSchema = z.object({ token: z.string() });

export async function offerHandoff(challenge: string) {
  const { data } = await authClient.$fetch('/handoff/offer', {
    body: { challenge },
    method: 'POST',
  });

  const offer = offerSchema.safeParse(data);

  if (!offer.success) {
    throw new Error('Couldn’t sign in. Try again.');
  }

  return offer.data.token;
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
