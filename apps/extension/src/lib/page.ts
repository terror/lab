import type { PanelFiles } from '@lab/protocol/extension';
import type { Browser } from 'wxt/browser';
import { browser } from 'wxt/browser';

type Page = { html: string; text: string; title: string; url: string };

const EVERY_PAGE = { origins: ['<all_urls>'] };

const ENOUGH = 200;

const NAME_LENGTH = 80;

const UNREADABLE = 'Couldn’t read this page. Open a website and try again.';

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

async function readHtml({ html, text, title, url }: Page) {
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

  return textFile(name, url, `# ${name || url}\n\n${found}\n`);
}

async function download(url: string) {
  const response = await fetch(url, { credentials: 'include' }).catch(
    () => undefined
  );

  return response?.ok ? response.blob() : undefined;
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

async function readTab({ id, url }: Browser.tabs.Tab) {
  if (id === undefined || !url || !/^https?:/.test(url)) {
    throw new Error(UNREADABLE);
  }

  const [found] = await browser.scripting
    .executeScript({ func: snapshot, target: { tabId: id } })
    .catch(() => []);

  const page = found?.result;

  if (page && !page.pdf) {
    return readHtml(page);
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

async function allowPages() {
  if (!(await browser.permissions.request(EVERY_PAGE))) {
    throw new Error('Lab can’t read pages until you allow it. Try again.');
  }
}

export async function readOpenPage(allowed: boolean) {
  if (!allowed) {
    await allowPages();
  }

  const [tab] = await browser.tabs.query({ active: true, currentWindow: true });

  if (!tab) {
    throw new Error(UNREADABLE);
  }

  return readTab(tab);
}
