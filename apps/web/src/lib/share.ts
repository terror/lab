import { withoutCitations } from '@lab/sdk/citations';

import { notifyError } from './feel/notify';

export const canShare = 'share' in navigator;

function canceled(error: unknown) {
  return error instanceof DOMException && error.name === 'AbortError';
}

export function orNotify(work: Promise<void>, failure: string) {
  work.catch((error: unknown) => {
    if (!canceled(error)) {
      notifyError(failure);
    }
  });
}

function unmarked(markdown: string) {
  return markdown
    .replace(/!?\[([^\]]*)\]\(((?:[^()]|\([^()]*\))*)\)/g, '$1 ($2)')
    .replace(/^#{1,6}[ \t]+/gm, '')
    .replace(/(\*\*|~~)(?=\S)(.+?)(?<=\S)\1/g, '$2');
}

export function shareText(markdown: string) {
  const text = markdown
    .split(/(```[\s\S]*?```)/)
    .map((part) =>
      part.startsWith('```') ? part : unmarked(withoutCitations(part))
    )
    .join('')
    .trim();

  orNotify(navigator.share({ text }), 'Couldn’t share that. Try again.');
}
