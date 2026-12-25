import type { PDFDocumentProxy } from 'pdfjs-dist';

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

async function documentText(document: PDFDocumentProxy) {
  const pages = await Promise.all(
    Array.from({ length: document.numPages }, async (_, index) => {
      const page = await document.getPage(index + 1);

      const { items } = await page.getTextContent();

      return items
        .map((item) => {
          if (!('str' in item)) {
            return '';
          }

          return item.hasEOL ? `${item.str}\n` : item.str;
        })
        .join('');
    })
  );

  return pages.join('\n\n').trim();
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

export async function readPdf(file: Blob, maxImages: number) {
  const task = await openPdf(new Uint8Array(await file.arrayBuffer()));

  try {
    const document = await task.promise;

    const [text, image] = await Promise.all([
      documentText(document),
      thumbnail(document).catch(() => null),
    ]);

    const pages = document.numPages;

    return {
      images: text || pages > maxImages ? [] : await pageImages(document),
      pages,
      text,
      thumbnail: image ?? undefined,
    };
  } finally {
    await task.destroy();
  }
}
