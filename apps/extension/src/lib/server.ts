import { parseAddress } from '@lab/protocol/address';
import type { LabPlace } from '@lab/protocol/extension';
import { browser } from 'wxt/browser';
import { storage } from 'wxt/utils/storage';
import { z } from 'zod';

import { forgetCapture } from './capture';

const serverItem = storage.defineItem<string>('local:server');

export const placeItem = storage.defineItem<LabPlace>('session:place');

const signInSchema = z.object({ passwords: z.boolean() });

function accessTo(server: string) {
  const { hostname, protocol } = new URL(server);

  return { origins: [`${protocol}//${hostname}/*`] };
}

export async function findLab(server: string) {
  const response = await fetch(`${server}/api/sign-in`).catch(
    (error: unknown) => {
      throw new Error(
        `Couldn’t reach ${server}. Check the address and your connection.`,
        { cause: error }
      );
    }
  );

  const found: unknown = await response.json().catch(() => undefined);

  if (!response.ok || !signInSchema.safeParse(found).success) {
    throw new Error(`There’s no Lab at ${server}`);
  }
}

export async function connect(address: string) {
  const server = parseAddress(address);

  if (!(await browser.permissions.request(accessTo(server)))) {
    throw new Error('Lab can’t open here until you allow it. Try again.');
  }

  try {
    await findLab(server);
  } catch (error) {
    await browser.permissions.remove(accessTo(server));
    throw error;
  }

  await placeItem.removeValue();
  await serverItem.setValue(server);
}

export async function disconnect() {
  const server = await serverItem.getValue();

  await serverItem.removeValue();
  await forgetCapture();

  if (server) {
    await browser.permissions.remove(accessTo(server));
  }
}

export async function connectedServer() {
  const server = await serverItem.getValue();

  if (!server) {
    return undefined;
  }

  if (await browser.permissions.contains(accessTo(server))) {
    return server;
  }

  await serverItem.removeValue();

  return undefined;
}

export function onServerChange(listener: () => void) {
  const unwatch = serverItem.watch(listener);

  browser.permissions.onRemoved.addListener(listener);

  return () => {
    unwatch();
    browser.permissions.onRemoved.removeListener(listener);
  };
}
