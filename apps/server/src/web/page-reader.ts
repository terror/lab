import { once } from 'node:events';
import { Worker } from 'node:worker_threads';

import { openPublic } from '../core/open-public';
import { within } from '../core/requests';
import { takeTurns } from '../core/turns';
import { pageWorkerCode } from './page-worker-code' with { type: 'macro' };
import type { PageOptions, ParsedPage, UnparsedPage, WebPage } from './types';

const ACCEPT = 'text/html,application/xhtml+xml,text/*;q=0.9,*/*;q=0.5';

const HTML_LENGTH = 3_000_000;

const PARSE_TIMEOUT = 10_000;

const HTML = /^(?:text\/html|application\/xhtml\+xml)\b/i;

const TEXT = /^(?:text\/|application\/(?:[\w.-]+\+)?(?:json|xml)\b)/i;

export class EmptyPageError extends Error {
  readonly url: string;

  constructor(url: string) {
    super(`Unable to read ${url}. It has no text without running its scripts.`);

    this.url = url;
  }
}

const workerCode = pageWorkerCode();

const inTurn = takeTurns(2);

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

async function parsePage(page: UnparsedPage, stopped: AbortSignal | undefined) {
  stopped?.throwIfAborted();

  const signal = within(PARSE_TIMEOUT, stopped);

  const worker = new Worker(workerCode, { eval: true, workerData: page });

  try {
    const [parsed] = (await once(worker, 'message', { signal })) as [
      ParsedPage,
    ];

    return parsed;
  } catch (error) {
    stopped?.throwIfAborted();

    if (signal.aborted) {
      throw new Error(`Unable to read ${page.url}. It took too long.`, {
        cause: error,
      });
    }

    throw error;
  } finally {
    await worker.terminate();
  }
}

export async function readPage(
  { images, links, url: address }: PageOptions,
  signal: AbortSignal | undefined
): Promise<WebPage> {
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

  const parsed = await inTurn(() =>
    parsePage({ html, images, links, url }, signal)
  );

  if (!parsed.text.trim()) {
    throw new EmptyPageError(url);
  }

  return { ...parsed, title: parsed.title || url, url };
}
