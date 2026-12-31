import type { PDFDocumentProxy } from 'pdfjs-dist';

const PAGE_BATCH = 32;

const PAGE_DIMENSION = 2000;

const THUMBNAIL_WIDTH = 480;

async function pdfjs() {
  const [library, worker, jbig2, openjpeg, { cmaps }] = await Promise.all([
    import('pdfjs-dist'),
    import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
    import('pdfjs-dist/wasm/jbig2.wasm?url'),
    import('pdfjs-dist/wasm/openjpeg.wasm?url'),
    import('./pdf-cmaps'),
  ]);

  library.GlobalWorkerOptions.workerSrc = worker.default;

  const files = new Map([
    ...cmaps,
    ['jbig2.wasm', jbig2.default],
    ['openjpeg.wasm', openjpeg.default],
  ]);

  class BundledFiles {
    async fetch({ filename }: { filename: string }) {
      const url = files.get(filename);

      const response = url ? await fetch(url) : undefined;

      if (!response?.ok) {
        throw new Error(`Unable to load ${filename}`);
      }

      return new Uint8Array(await response.arrayBuffer());
    }
  }

  return { BundledFiles, library };
}

export async function openPdf(data: Uint8Array) {
  const { BundledFiles, library } = await pdfjs();

  return library.getDocument({ BinaryDataFactory: BundledFiles, data });
}

export type ReadProgress = { done: number; total: number };

type OnProgress = (progress: ReadProgress) => void;

async function pageText(document: PDFDocumentProxy, number: number) {
  const page = await document.getPage(number);

  const { items } = await page.getTextContent();

  return items
    .map((item) => {
      if (!('str' in item)) {
        return '';
      }

      return item.hasEOL ? `${item.str}\n` : item.str;
    })
    .join('');
}

async function documentText(
  document: PDFDocumentProxy,
  limit: number,
  onProgress: OnProgress | undefined
) {
  const total = document.numPages;

  let text = '';

  for (let done = 0; done < total && text.trim().length <= limit;) {
    const start = done + 1;

    const pages = await Promise.all(
      Array.from({ length: Math.min(PAGE_BATCH, total - done) }, (_, index) =>
        pageText(document, start + index)
      )
    );

    text += pages.map((page) => `${page}\n\n`).join('');
    done += pages.length;

    onProgress?.({ done, total });
  }

  return text.trim();
}

export async function renderPage(
  document: PDFDocumentProxy,
  number: number,
  canvas: HTMLCanvasElement,
  width: number
) {
  const page = await document.getPage(number);

  const viewport = page.getViewport({
    scale: width / page.getViewport({ scale: 1 }).width,
  });

  canvas.width = Math.floor(viewport.width);
  canvas.height = Math.floor(viewport.height);

  await page.render({ canvas, viewport }).promise;
}

function toBlob(canvas: HTMLCanvasElement, type: string) {
  return new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type));
}

async function thumbnail(document: PDFDocumentProxy) {
  const canvas = window.document.createElement('canvas');

  await renderPage(document, 1, canvas, THUMBNAIL_WIDTH);

  return toBlob(canvas, 'image/png');
}

async function pageImages(document: PDFDocumentProxy) {
  const canvas = window.document.createElement('canvas');

  const images = new Array<Blob>();

  for (let number = 1; number <= document.numPages; number += 1) {
    const page = await document.getPage(number);

    const { height, width } = page.getViewport({ scale: 1 });

    await renderPage(
      document,
      number,
      canvas,
      (PAGE_DIMENSION * width) / Math.max(height, width)
    );

    const image = await toBlob(canvas, 'image/jpeg');

    if (image) {
      images.push(image);
    }
  }

  return images;
}

export async function readPdf(
  file: Blob,
  maxImages: number,
  limit = Infinity,
  onProgress?: OnProgress
) {
  const task = await openPdf(new Uint8Array(await file.arrayBuffer()));

  try {
    const document = await task.promise;

    const text = await documentText(document, limit, onProgress);

    const pages = document.numPages;

    if (text) {
      const image = await thumbnail(document).catch(() => null);

      return { images: [], pages, text, thumbnail: image ?? undefined };
    }

    return {
      images: pages > maxImages ? [] : await pageImages(document),
      pages,
      text,
    };
  } finally {
    await task.destroy();
  }
}
