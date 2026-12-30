import { openPublic } from '../core/open-public';
import { readPicture } from '../sandbox/pictures';

const ACCEPT = 'image/webp,image/png,image/jpeg,image/gif';

export async function downloadPicture(
  url: string,
  signal: AbortSignal | undefined
) {
  const { response } = await openPublic(url, ACCEPT, signal);

  const content = await response.bytes();

  const picture = await readPicture(content);

  if (!picture) {
    throw new Error(`${url} is not a PNG, JPEG, GIF, or WebP image.`);
  }

  if (picture.large) {
    throw new Error(`The image at ${url} is too large to show.`);
  }

  return { content, mimeType: picture.mimeType, type: picture.type };
}
