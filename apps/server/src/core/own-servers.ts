import { HTTPException } from 'hono/http-exception';

import { env } from '../env';
import { guardedFetch, isLinkLocal } from './addresses';

export const NO_KEY = 'none';

const thisComputer = new Set(['127.0.0.1', '[::1]', 'localhost']);

export function serverFetch(url: string | URL, init?: RequestInit) {
  return guardedFetch(url, init, isLinkLocal);
}

export function serverAddress(value: string, example: string) {
  const url = URL.parse(value.includes('://') ? value : `http://${value}`);

  if (!url || !['http:', 'https:'].includes(url.protocol) || url.username) {
    throw new HTTPException(400, {
      message: `Enter an address like ${example}`,
    });
  }

  if (env.LAB_LOCALHOST && thisComputer.has(url.hostname)) {
    url.hostname = env.LAB_LOCALHOST;
  }

  return `${url.origin}${url.pathname.replace(/\/+$/, '')}`;
}
