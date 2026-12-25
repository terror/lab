import { download } from '@/lib/download';
import { useDark } from '@/lib/feel/theme';
import { appBridge } from '@lab/server/app-kit';
import { useMutation } from '@tanstack/react-query';

import { type FrameView, framed } from './frame-theme';

const vendored =
  /<script\b[^>]*\bsrc=["']?(\/frame\/vendor\/\w+\.js)["']?[^>]*>\s*<\/script>/gi;

const alone = `<script>
(() => {
  const { title } = document;
  const name = (key) => 'lab:' + title + ':' + key;
  const stored = {
    'store.delete': ({ key }) => localStorage.removeItem(name(key)),
    'store.get': ({ key }) => localStorage.getItem(name(key)),
    'store.set': ({ key, value }) => localStorage.setItem(name(key), value),
  };
  const call = async (method, args) => {
    if (!stored[method]) {
      throw new Error('This part of the app only works in Lab.');
    }
    return stored[method](args);
  };
  window.lab = (${appBridge})(call, () => undefined);
})();
</script>`;

const policy = `<meta http-equiv="content-security-policy" content="default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval'; style-src 'unsafe-inline'; img-src data: blob:; media-src data: blob:; font-src data:">`;

const page =
  '<style>body{box-sizing:border-box;max-width:72rem;margin:0 auto!important;padding:1.5rem!important}html{background:var(--background)}</style>';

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

        const code = await response.text();

        return [path, code.replaceAll(/<\/script/gi, '<\\/script')] as const;
      })
    )
  );

  return html.replaceAll(
    vendored,
    (_, path: string) => `<script>${scripts.get(path)}</script>`
  );
}

export async function standalone(
  title: string,
  html: string,
  view: Omit<FrameView, 'fill'>
) {
  return [
    '<!doctype html><html><head><meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width,initial-scale=1">',
    `<title>${escaped(title)}</title>`,
    policy,
    page,
    alone,
    await inlined(framed(html, { ...view, fill: true })),
  ].join('');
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
