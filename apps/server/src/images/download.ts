import { imageTypes } from '@lab/protocol/schemas';
import { z } from 'zod';

import { limitResponses, publicFetch } from '../core/addresses';
import { readPicture } from '../sandbox/pictures';

const REDIRECT_LIMIT = 5;

const TIMEOUT = 20_000;

const headers = {
  accept: 'image/webp,image/png,image/jpeg,image/gif',
  'user-agent': 'Lab/1.0',
};

const redirects = new Set([301, 302, 303, 307, 308]);

const fetchPublic = limitResponses(publicFetch);

async function follow(
  url: string,
  signal: AbortSignal,
  left = REDIRECT_LIMIT
): Promise<Response> {
  if (!/^https?:$/.test(new URL(url).protocol)) {
    throw new Error('Only http and https addresses can be opened.');
  }

  const response = await fetchPublic(url, { headers, signal });

  const location = response.headers.get('location');

  if (!redirects.has(response.status) || !location) {
    return response;
  }

  await response.body?.cancel();

  if (left === 0) {
    throw new Error('The address redirects too many times.');
  }

  return follow(new URL(location, url).href, signal, left - 1);
}

export async function downloadPicture(
  url: string,
  signal: AbortSignal | undefined
) {
  const response = await follow(
    url,
    AbortSignal.any([AbortSignal.timeout(TIMEOUT), ...(signal ? [signal] : [])])
  );

  if (!response.ok) {
    await response.body?.cancel();

    throw new Error(`Unable to load ${url} (${response.status}).`);
  }

  const content = await response.bytes();

  const picture = await readPicture(content);

  if (!picture) {
    throw new Error(`${url} is not a PNG, JPEG, GIF, or WebP image.`);
  }

  if (picture.large) {
    throw new Error(`The image at ${url} is too large to show.`);
  }

  const { type } = picture;

  return {
    content,
    mimeType: z.enum(imageTypes).catch('image/png').parse(type),
    type,
  };
}
