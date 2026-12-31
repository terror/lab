import { parseAddress } from '@lab/protocol/address';
import {
  CryptoDigestAlgorithm,
  CryptoEncoding,
  digestStringAsync,
  getRandomBytes,
} from 'expo-crypto';
import { openAuthSessionAsync } from 'expo-web-browser';
import { Networking } from 'react-native';
import { z } from 'zod';

import { connect } from './client';
import { currentServer, setServer } from './server';

const RETURN = 'com.scalzulli.lab.desktop://signed-in';

const signInSchema = z.object({ passwords: z.boolean() });

function urlSafe(base64: string) {
  return base64.replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}

async function pair() {
  const verifier = urlSafe(btoa(String.fromCharCode(...getRandomBytes(32))));

  const challenge = await digestStringAsync(
    CryptoDigestAlgorithm.SHA256,
    verifier,
    { encoding: CryptoEncoding.BASE64 }
  );

  return { challenge: urlSafe(challenge), verifier };
}

function post(server: string, path: string, body: unknown) {
  return fetch(`${server}/api/auth/${path}`, {
    body: JSON.stringify(body),
    headers: { 'content-type': 'application/json', origin: server },
    method: 'POST',
  });
}

async function find(server: string) {
  const page = connect(server)['sign-in'];

  const response = await page.$get().catch((error: unknown) => {
    throw new Error(
      `Couldn’t reach ${server}. Check the address and your connection.`,
      { cause: error }
    );
  });

  const found: unknown = await response.json().catch(() => undefined);

  if (!response.ok || !signInSchema.safeParse(found).success) {
    throw new Error(`There’s no Lab at ${server}`);
  }
}

export async function signIn(address: string) {
  const server = parseAddress(address);

  await find(server);

  const { challenge, verifier } = await pair();

  const page = new URL('/desktop', server);

  page.searchParams.set('challenge', challenge);

  const result = await openAuthSessionAsync(page.href, RETURN);

  if (result.type !== 'success') {
    return;
  }

  const token = new URL(result.url).searchParams.get('token');

  const accepted = await post(server, 'handoff/accept', { token, verifier });

  if (!accepted.ok) {
    throw new Error('Couldn’t sign in. Try again.');
  }

  setServer(server);
}

export async function signOut() {
  const response = await post(currentServer(), 'sign-out', {}).catch(
    () => undefined
  );

  if (!response?.ok) {
    throw new Error('Couldn’t sign out. Check your connection and try again.');
  }

  setServer(undefined);
}

// For a Lab that can’t be reached, where the session itself stays open.
export function forgetServer() {
  Networking.clearCookies(() => setServer(undefined));
}
