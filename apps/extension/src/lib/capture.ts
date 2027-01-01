import type { Browser } from 'wxt/browser';
import { browser } from 'wxt/browser';
import { storage } from 'wxt/utils/storage';

type Subject =
  | { frameId: number; kind: 'selection'; source: string; text: string }
  | { kind: 'image'; url: string }
  | { kind: 'link'; url: string }
  | { kind: 'page' };

export type Capture = {
  at: number;
  subject: Subject;
  tabId: number;
  url: string;
  windowId: number;
};

const FRESH = 60_000;

const captureItem = storage.defineItem<Capture>('session:capture');

export const MENU: { kind: Subject['kind']; title: string }[] = [
  { kind: 'image', title: 'Add image to Lab' },
  { kind: 'link', title: 'Add link to Lab' },
  { kind: 'page', title: 'Add page to Lab' },
  { kind: 'selection', title: 'Add selection to Lab' },
];

export function subjectOf({
  frameId = 0,
  frameUrl,
  linkUrl = '',
  menuItemId,
  pageUrl = '',
  selectionText = '',
  srcUrl = '',
}: Browser.contextMenus.OnClickData): Subject | undefined {
  switch (menuItemId) {
    case 'image':
      return { kind: 'image', url: srcUrl };
    case 'link':
      return { kind: 'link', url: linkUrl };
    case 'page':
      return { kind: 'page' };
    case 'selection':
      return {
        frameId,
        kind: 'selection',
        source: frameUrl ?? pageUrl,
        text: selectionText,
      };
    default:
      return undefined;
  }
}

export async function capture(
  subject: Subject,
  { id, url = '', windowId }: Pick<Browser.tabs.Tab, 'id' | 'url' | 'windowId'>
) {
  if (id !== undefined) {
    await captureItem.setValue({
      at: Date.now(),
      subject,
      tabId: id,
      url,
      windowId,
    });
  }
}

export async function forgetCapture() {
  await captureItem.removeValue();
}

async function takeCapture() {
  const [taken, { id }] = await Promise.all([
    captureItem.getValue(),
    browser.windows.getCurrent(),
  ]);

  if (taken?.windowId !== id) {
    return undefined;
  }

  await forgetCapture();

  return taken && Date.now() - taken.at < FRESH ? taken : undefined;
}

export function onCapture(listener: (capture: Capture) => void) {
  const take = async () => {
    const taken = await takeCapture();

    if (taken) {
      listener(taken);
    }
  };

  void take();

  return captureItem.watch(() => void take());
}
