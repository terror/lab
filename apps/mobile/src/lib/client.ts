import { call as callLab, hasStatus } from '@lab/sdk/call';
import type { AppType } from '@lab/server';
import { type ClientResponse, hc } from 'hono/client';

import { currentServer, setServer } from './server';

export function connect(server: string) {
  return hc<AppType>(`${server}/api`);
}

export function client() {
  return connect(currentServer());
}

export async function call<T extends ClientResponse<unknown>>(
  response: Promise<T>
) {
  try {
    return await callLab(response);
  } catch (error) {
    if (hasStatus(error, 401)) {
      setServer(undefined);
    }

    throw error;
  }
}
