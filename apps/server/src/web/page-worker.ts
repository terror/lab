import { Defuddle } from 'defuddle/node';
import { parseHTML } from 'linkedom';
import { parentPort, workerData } from 'node:worker_threads';

import {
  PAGE_FRAMES,
  PAGE_IMAGES,
  type ParsedPage,
  type UnparsedPage,
  type WebImage,
} from './types';

const LINK =
  /(!?)\[((?:\\.|[^\]\\]){0,1000})\]\((?:\([^()]{0,1000}\)|[^()]){0,4000}\)/g;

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

const HIDDEN = /display:\s*none|visibility:\s*hidden/i;

function framesIn(html: string) {
  const frames: string[] = [];

  new HTMLRewriter()
    .on('iframe:not([src]), object:not([data])', {
      element: (frame) => {
        const read = (name: string) => frame.getAttribute(name) ?? '';

        if (
          read('width') !== '0' &&
          read('height') !== '0' &&
          !HIDDEN.test(read('style'))
        ) {
          frames.push((read('title') || read('aria-label')).trim());
        }
      },
    })
    .transform(html);

  return frames.slice(0, PAGE_FRAMES);
}

function scriptedIn(html: string) {
  let scripted = false;

  new HTMLRewriter()
    .on('script:not([type="application/ld+json"])', {
      element: () => {
        scripted = true;
      },
    })
    .transform(html);

  return scripted;
}

async function parsePage({
  html,
  images,
  links,
  url,
}: UnparsedPage): Promise<ParsedPage> {
  const { document } = parseHTML(html) as unknown as { document: never };

  const { content, title } = await Defuddle(document, url, {
    markdown: true,
    removeImages: true,
    useAsync: false,
  });

  const text = links
    ? content
    : content.replaceAll(LINK, (_, image: string, label: string) =>
        image ? '' : label
      );

  return {
    frames: framesIn(html),
    images: images ? imagesIn(html, url) : [],
    scripted: scriptedIn(html),
    text,
    title,
  };
}

parentPort?.postMessage(await parsePage(workerData as UnparsedPage), []);
