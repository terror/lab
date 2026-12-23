import { authClient } from './auth';

const SCHEME = 'com.scalzulli.lab.desktop';

const SIGNED_IN = 'lab:signed-in';

declare global {
  interface Window {
    labDesktop?: true;
  }

  interface WindowEventMap {
    [SIGNED_IN]: CustomEvent<string>;
  }
}

export function inDesktopApp() {
  return window.labDesktop === true;
}

function encode(bytes: Uint8Array) {
  return btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '');
}

export async function askBrowser() {
  const verifier = encode(crypto.getRandomValues(new Uint8Array(32)));

  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(verifier)
  );

  const url = new URL('/desktop', window.location.origin);

  url.searchParams.set('challenge', encode(new Uint8Array(digest)));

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

export function onSignedIn(listener: (token: string) => void) {
  const handle = ({ detail }: WindowEventMap[typeof SIGNED_IN]) =>
    listener(detail);

  window.addEventListener(SIGNED_IN, handle);

  return () => window.removeEventListener(SIGNED_IN, handle);
}
