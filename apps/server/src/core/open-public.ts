import { limitResponses, publicFetch } from './addresses';
import { within } from './requests';

const REDIRECT_LIMIT = 5;

const TIMEOUT = 20_000;

const redirects = new Set([301, 302, 303, 307, 308]);

const fetchPublic = limitResponses(publicFetch);

async function follow(
  url: string,
  accept: string,
  signal: AbortSignal,
  left = REDIRECT_LIMIT
): Promise<{ response: Response; url: string }> {
  if (!/^https?:$/.test(new URL(url).protocol)) {
    throw new Error('Only http and https addresses can be opened.');
  }

  const response = await fetchPublic(url, {
    headers: { accept, 'user-agent': 'Lab/1.0' },
    signal,
  });

  const location = response.headers.get('location');

  if (!redirects.has(response.status) || !location) {
    return { response, url };
  }

  await response.body?.cancel();

  if (left === 0) {
    throw new Error('The address redirects too many times.');
  }

  return follow(new URL(location, url).href, accept, signal, left - 1);
}

export async function openPublic(
  url: string,
  accept: string,
  signal: AbortSignal | undefined
) {
  const opened = await follow(url, accept, within(TIMEOUT, signal));

  if (!opened.response.ok) {
    await opened.response.body?.cancel();

    throw new Error(`Unable to load ${url} (${opened.response.status}).`);
  }

  return opened;
}
