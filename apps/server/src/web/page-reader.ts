import { Defuddle } from 'defuddle/node';
import { parseHTML } from 'linkedom';

import { openPublic } from '../core/open-public';
import type { WebImage } from './service';

const ACCEPT = 'text/html,application/xhtml+xml,text/*;q=0.9,*/*;q=0.5';

const HTML_LENGTH = 3_000_000;

const PAGE_IMAGES = 30;

const HTML = /^(?:text\/html|application\/xhtml\+xml)\b/i;

const TEXT = /^(?:text\/|application\/(?:[\w.-]+\+)?(?:json|xml)\b)/i;

const LINK =
  /(!?)\[((?:\\.|[^\]\\]){0,1000})\]\((?:\([^()]{0,1000}\)|[^()]){0,4000}\)/g;

function charset(type: string, bytes: Uint8Array) {
  const start = new TextDecoder('latin1').decode(bytes.subarray(0, 1024));

  return (
    /charset=["']?([\w-]+)/i.exec(type) ??
    /<meta[^>]+charset=["']?([\w-]+)/i.exec(start)
  )?.[1];
}

function decode(type: string, bytes: Uint8Array) {
  try {
    return new TextDecoder(
      charset(type, bytes) as Bun.Encoding | undefined
    ).decode(bytes);
  } catch {
    return new TextDecoder().decode(bytes);
  }
}

function imagesIn(html: string, page: string) {
  const images: WebImage[] = [];

  new HTMLRewriter()
    .on('img[src]', {
      element: (image) => {
        const url = URL.parse(image.getAttribute('src') ?? '', page)?.href;

        if (url && /^https?:/.test(url)) {
          images.push({ alt: image.getAttribute('alt') ?? '', url });
        }
      },
    })
    .transform(html);

  return images.slice(0, PAGE_IMAGES);
}

export async function readPage(
  address: string,
  { images = false, links = false }: { images?: boolean; links?: boolean },
  signal: AbortSignal | undefined
) {
  const { response, url } = await openPublic(address, ACCEPT, signal);

  const type = response.headers.get('content-type') ?? 'text/html';

  if (!HTML.test(type) && !TEXT.test(type)) {
    await response.body?.cancel();

    throw new Error(`Unable to read ${url}, because it is not a web page.`);
  }

  const source = decode(type, await response.bytes());

  if (!HTML.test(type)) {
    return { images: [], text: source, title: url, url };
  }

  const html = source.slice(0, HTML_LENGTH);

  const { document } = parseHTML(html) as unknown as { document: never };

  const { content, title } = await Defuddle(document, url, {
    markdown: true,
    removeImages: true,
    useAsync: false,
  });

  if (!content.trim()) {
    throw new Error(
      `Unable to read ${url}. It has no text without running its scripts.`
    );
  }

  return {
    images: images ? imagesIn(html, url) : [],
    text: links
      ? content
      : content.replaceAll(LINK, (_, image: string, text: string) =>
          image ? '' : text
        ),
    title: title || url,
    url,
  };
}
