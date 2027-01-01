import type { PanelFiles } from '@lab/protocol/extension';
import type { Browser } from 'wxt/browser';
import { browser } from 'wxt/browser';

import { googleExport, withoutPictures } from './google';
import { isVideo, readTranscript } from './youtube';

type Page = {
  html: string;
  text: string;
  title: string;
  transcript?: string;
  url: string;
};

const EVERY_PAGE = { origins: ['<all_urls>'] };

const DRAWN = 512;

const ENOUGH = 200;

const NAME_LENGTH = 80;

const UNREADABLE = 'Couldn’t read this page. Open a website and try again.';

export class Blocked extends Error {}

function snapshot() {
  return {
    html: document.documentElement.outerHTML,
    pdf: document.contentType === 'application/pdf',
    text: document.body?.innerText ?? '',
    title: document.title,
    url: window.location.href,
  };
}

export function fileName(title: string, url: string, extension: string) {
  const name = Array.from(title.replaceAll(/[\s\p{Cc}/\\:]+/gu, ' '))
    .slice(0, NAME_LENGTH)
    .join('')
    .trim();

  return `${name || new URL(url).hostname}.${extension}`;
}

function textFile(name: string, source: string, text: string): PanelFiles {
  const file = new File([text], fileName(name, source, 'md'), {
    type: 'text/markdown',
  });

  return { files: [file], source };
}

async function readHtml({ html, text, title, transcript, url }: Page) {
  const { default: Defuddle } = await import('defuddle/full');

  const page = new DOMParser().parseFromString(html, 'text/html');

  const name = title || page.title;

  const { content } = new Defuddle(page, {
    markdown: true,
    removeImages: true,
    url,
  }).parse();

  const found = content.length < ENOUGH ? text.trim() || content : content;

  if (!found) {
    throw new Error('There’s no text on this page to add.');
  }

  const parts = [
    `# ${name || url}`,
    found,
    ...(transcript === undefined
      ? []
      : ['## Transcript', transcript || 'No transcript was found.']),
  ];

  return textFile(name, url, `${parts.join('\n\n')}\n`);
}

async function request(url: string) {
  return fetch(url, { credentials: 'include' }).catch((error: unknown) => {
    throw new Blocked('Couldn’t open this. Try again.', { cause: error });
  });
}

async function download(url: string) {
  const response = await request(url);

  return response.ok ? response.blob() : undefined;
}

async function readGoogle(
  { extension, type, url }: NonNullable<ReturnType<typeof googleExport>>,
  source: string
): Promise<PanelFiles> {
  const response = await request(url);

  const [, name] =
    /filename\*=UTF-8''([^;]+)/.exec(
      response.headers.get('content-disposition') ?? ''
    ) ?? [];

  if (!response.ok || !name) {
    throw new Error(
      'Couldn’t read this file. Its owner may not allow downloads.'
    );
  }

  const content =
    extension === 'md'
      ? withoutPictures(await response.text())
      : await response.blob();

  const title = decodeURIComponent(name).replace(/\.[a-z]+$/, '');

  const file = new File([content], fileName(title, source, extension), {
    type,
  });

  return { files: [file], source };
}

function lastPart(url: string) {
  const name = new URL(url).pathname.split('/').at(-1) ?? '';

  return name.replace(/\.[a-z\d]{1,10}$/i, '');
}

function isPdf(file: Blob | undefined) {
  return file?.type.startsWith('application/pdf') === true;
}

function pdfFile(pdf: Blob, source: string): PanelFiles {
  const file = new File([pdf], fileName(lastPart(source), source, 'pdf'), {
    type: 'application/pdf',
  });

  return { files: [file], source };
}

async function drawn(image: Blob) {
  const url = URL.createObjectURL(image);

  try {
    const picture = new Image();

    picture.src = url;

    await picture.decode();

    const canvas = new OffscreenCanvas(
      picture.naturalWidth || DRAWN,
      picture.naturalHeight || DRAWN
    );

    canvas
      .getContext('2d')
      ?.drawImage(picture, 0, 0, canvas.width, canvas.height);

    return await canvas.convertToBlob();
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function readImage(url: string): Promise<PanelFiles> {
  const image = await download(url);

  if (!image?.type.startsWith('image/')) {
    throw new Error('Couldn’t get this image. Try again.');
  }

  const known = /^image\/(gif|jpeg|png|webp)$/.exec(image.type)?.[1];

  const picture = known ? image : await drawn(image);

  const file = new File(
    [picture],
    fileName(lastPart(url), url, known ?? 'png'),
    { type: picture.type }
  );

  return { files: [file], source: url };
}

export async function readLink(url: string) {
  const google = googleExport(url);

  if (google) {
    return readGoogle(google, url);
  }

  const linked = await download(url);

  if (linked && isPdf(linked)) {
    return pdfFile(linked, url);
  }

  if (!linked?.type.startsWith('text/html')) {
    throw new Error('Couldn’t read this link. Open it and try again.');
  }

  return readHtml({ html: await linked.text(), text: '', title: '', url });
}

export async function readSelection(
  tab: Browser.tabs.Tab,
  { frameId, source, text }: { frameId: number; source: string; text: string }
) {
  const [found] = await browser.scripting
    .executeScript({
      func: () => window.getSelection()?.toString(),
      target: {
        frameIds: [frameId],
        tabId: tab.id ?? browser.tabs.TAB_ID_NONE,
      },
    })
    .catch(() => []);

  return textFile(
    `Selection from ${tab.title || new URL(source).hostname}`,
    source,
    found?.result || text
  );
}

async function transcriptOf(tabId: number) {
  const [found] = await browser.scripting
    .executeScript({ func: readTranscript, target: { tabId } })
    .catch(() => []);

  return found?.result ?? '';
}

export async function readTab({ id, url }: Browser.tabs.Tab) {
  if (id === undefined || !url || !/^https?:/.test(url)) {
    throw new Error(UNREADABLE);
  }

  const google = googleExport(url);

  if (google) {
    return readGoogle(google, url);
  }

  const [found] = await browser.scripting
    .executeScript({ func: snapshot, target: { tabId: id } })
    .catch(() => []);

  const page = found?.result;

  if (page && !page.pdf) {
    const transcript = isVideo(url) ? await transcriptOf(id) : undefined;

    return readHtml({ ...page, transcript });
  }

  const pdf = await download(url);

  if (!pdf || !isPdf(pdf)) {
    throw new Error(UNREADABLE);
  }

  return pdfFile(pdf, url);
}

export async function readsPages() {
  return browser.permissions.contains(EVERY_PAGE);
}

export async function allowPages() {
  if (!(await browser.permissions.request(EVERY_PAGE))) {
    throw new Error('Lab can’t read pages until you allow it. Try again.');
  }
}

async function openTab(allowed: boolean) {
  if (!allowed) {
    await allowPages();
  }

  const [tab] = await browser.tabs.query({ active: true, currentWindow: true });

  if (!tab?.url || !/^https?:/.test(tab.url)) {
    throw new Error(UNREADABLE);
  }

  return { ...tab, url: tab.url };
}

export async function readOpenPage(allowed: boolean) {
  return readTab(await openTab(allowed));
}

export async function takeScreenshot(allowed: boolean): Promise<PanelFiles> {
  const { title, url, windowId } = await openTab(allowed);

  const taken = await browser.tabs
    .captureVisibleTab(windowId, { format: 'png' })
    .catch(() => undefined);

  if (!taken) {
    throw new Error('Couldn’t take a screenshot. Try again.');
  }

  const image = await fetch(taken).then((response) => response.blob());

  const file = new File(
    [image],
    fileName(`Screenshot of ${title || new URL(url).hostname}`, url, 'png'),
    { type: 'image/png' }
  );

  return { files: [file], source: url };
}
