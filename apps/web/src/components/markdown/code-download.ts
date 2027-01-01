import { extensionOf } from '@/lib/data/text-files';
import { download } from '@/lib/download';

export function onCodeDownload(event: Event) {
  const block =
    event.target instanceof Element
      ? event.target
          .closest('[data-code-action=download]')
          ?.closest<HTMLElement>('[data-markdown=code-block]')
      : null;

  if (!block) {
    return;
  }

  event.stopPropagation();

  const code = block.querySelector('pre code')?.textContent ?? '';
  const { language = '' } = block.dataset;
  const name = /^[a-z\d]+$/i.test(language) ? language : 'txt';
  const extension = extensionOf(name.toLowerCase()) ?? name;

  download(`code.${extension}`, new Blob([code], { type: 'text/plain' }));
}
