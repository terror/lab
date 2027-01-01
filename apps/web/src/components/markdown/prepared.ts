import { useLayoutEffect, useRef } from 'react';

import { onCodeDownload } from './code-download';
import { onTableAction } from './table-actions';

const scrollable = [
  ['[data-markdown=code-block] pre', 'Code'],
  ['[data-table-rows]', 'Table'],
  ['[data-formula]', 'Formula'],
] as const;

function openInNewTab(root: HTMLElement) {
  for (const link of root.querySelectorAll('a[href^=http]:not([target])')) {
    link.setAttribute('rel', 'noreferrer');
    link.setAttribute('target', '_blank');
  }
}

function labelScrollers(root: HTMLElement) {
  for (const [selector, label] of scrollable) {
    for (const scroller of root.querySelectorAll(
      `${selector}:not([tabindex])`
    )) {
      scroller.setAttribute('aria-label', label);
      scroller.setAttribute('role', 'group');
      scroller.setAttribute('tabindex', '0');
    }
  }
}

function followLanguage(root: HTMLElement) {
  for (const item of root.querySelectorAll('li:not([dir])')) {
    item.setAttribute('dir', 'auto');
  }
}

function markCopied(root: HTMLElement) {
  for (const button of root.querySelectorAll(
    ':is([data-code-action=copy], [data-table-action=copy])'
  )) {
    button.toggleAttribute('data-copied', button.textContent === 'Copied');
  }
}

function hideFailed(root: HTMLElement) {
  for (const image of root.querySelectorAll<HTMLImageElement>(
    'img:not([data-failed])'
  )) {
    if (image.complete && image.naturalWidth === 0) {
      image.dataset.failed = '';
    }
  }
}

function prepare(root: HTMLElement) {
  followLanguage(root);
  hideFailed(root);
  labelScrollers(root);
  markCopied(root);
  openInNewTab(root);
}

function markFailed({ target }: Event) {
  if (target instanceof HTMLImageElement) {
    target.dataset.failed = '';
  }
}

export function usePrepared() {
  const ref = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const root = ref.current;

    if (!root) {
      return undefined;
    }

    prepare(root);

    const observer = new MutationObserver(() => prepare(root));

    observer.observe(root, {
      attributeFilter: ['data-failed', 'dir', 'tabindex', 'target'],
      childList: true,
      subtree: true,
    });

    root.addEventListener('click', onCodeDownload, true);
    root.addEventListener('click', onTableAction);
    root.addEventListener('error', markFailed, true);

    return () => {
      observer.disconnect();
      root.removeEventListener('click', onCodeDownload, true);
      root.removeEventListener('click', onTableAction);
      root.removeEventListener('error', markFailed, true);
    };
  }, []);

  return ref;
}
