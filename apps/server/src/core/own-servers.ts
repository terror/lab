import { HTTPException } from 'hono/http-exception';

import { guardedFetch, isLinkLocal } from './addresses';

export const NO_KEY = 'none';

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

  return `${url.origin}${url.pathname.replace(/\/+$/, '')}`;
}
