import { assertNever } from '@lab/protocol/assert';
import { browser } from 'wxt/browser';

import type { Capture } from './capture';
import { readImage, readLink, readSelection, readTab } from './page';

async function sameTab({ tabId, url }: Capture) {
  const tab = await browser.tabs.get(tabId).catch(() => undefined);

  if (!tab || (tab.url ?? '') !== url) {
    throw new Error('This page has changed since you added it. Try again.');
  }

  return tab;
}

export async function readCapture(capture: Capture) {
  const { subject } = capture;

  switch (subject.kind) {
    case 'image':
      return readImage(subject.url);
    case 'link':
      return readLink(subject.url);
    case 'page':
      return readTab(await sameTab(capture));
    case 'selection':
      return readSelection(await sameTab(capture), subject);
    default:
      return assertNever(subject);
  }
}
