import { Defuddle } from 'defuddle/node';
import { parseHTML } from 'linkedom';
import { parentPort, workerData } from 'node:worker_threads';

import {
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

  return { images: images ? imagesIn(html, url) : [], text, title };
}

parentPort?.postMessage(await parsePage(workerData as UnparsedPage), []);
