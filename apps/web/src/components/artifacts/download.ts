import { download } from '@/lib/download';
import { useDark } from '@/lib/feel/dark';
import lab from '@lab/app-kit/lab.js?raw';
import source from '@lab/app-kit/source.js?raw';
import page from '@lab/app-kit/standalone/page.html?raw';
import storage from '@lab/app-kit/standalone/storage.js?raw';
import store from '@lab/app-kit/store.js?raw';
import { callScript, fillTemplate, scriptElement } from '@lab/app-kit/template';
import { APP_MESSAGE_LENGTH } from '@lab/protocol/lengths';
import { useMutation } from '@tanstack/react-query';

import { type FrameView, framed } from './frame-theme';

const vendored =
  /<script\b[^>]*\bsrc=["']?(\/frame\/vendor\/\w+\.js)["']?[^>]*>\s*<\/script>/gi;

const storageScript = scriptElement(
  callScript([lab, source, store, storage], 'startStorage', {
    messageLength: APP_MESSAGE_LENGTH,
  })
);

function escaped(text: string) {
  return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;');
}

async function inlined(html: string) {
  const paths = [...html.matchAll(vendored)].flatMap(([, path]) => path ?? []);

  const scripts = new Map(
    await Promise.all(
      [...new Set(paths)].map(async (path) => {
        const response = await fetch(path).catch(() => undefined);

        if (!response?.ok) {
          throw new Error('Couldn’t download this app. Try again.');
        }

        return [path, scriptElement(await response.text())] as const;
      })
    )
  );

  return html.replaceAll(
    vendored,
    (_, path: string) => scripts.get(path) ?? ''
  );
}

export async function standalone(
  title: string,
  html: string,
  view: Omit<FrameView, 'fill'>
) {
  return fillTemplate(page, {
    app: await inlined(framed(html, { ...view, fill: true })),
    storage: storageScript,
    title: escaped(title),
  });
}

type Download = { html: string; kit?: number; title: string };

export function useDownloadApp() {
  const dark = useDark();

  return useMutation({
    mutationFn: async ({ html, kit, title }: Download) =>
      download(
        `${title.replaceAll(/[^\p{L}\p{M}\p{N}_-]+/gu, '-').toLowerCase()}.html`,
        new Blob([await standalone(title, html, { dark, kit })], {
          type: 'text/html',
        })
      ),
  });
}
