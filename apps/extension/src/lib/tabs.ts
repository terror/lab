import type { PanelFiles } from '@lab/protocol/extension';
import { browser } from 'wxt/browser';

import { allowPages, readLink, readTab } from './page';

export type OpenTab = { id: number; title: string; url: string };

const PATIENCE = 20_000;

export async function openTabs(
  server: string,
  allowed: boolean
): Promise<OpenTab[]> {
  if (!allowed) {
    await allowPages();
  }

  const tabs = await browser.tabs.query({ currentWindow: true });

  return tabs.flatMap(({ id, title, url }) =>
    id !== undefined &&
    url &&
    /^https?:/.test(url) &&
    new URL(url).origin !== server
      ? [{ id, title: title || new URL(url).hostname, url }]
      : []
  );
}

async function readOpenTab({ id, url }: OpenTab) {
  const tab = await browser.tabs.get(id);

  if (tab.url !== url) {
    throw new Error('This tab has moved on.');
  }

  return tab.discarded ? readLink(url) : readTab(tab);
}

async function orGiveUp<T>(read: Promise<T>) {
  return Promise.race([
    read,
    new Promise<never>((_resolve, reject) => {
      setTimeout(() => reject(new Error('This tab took too long.')), PATIENCE);
    }),
  ]);
}

export async function readTabs(tabs: readonly OpenTab[]) {
  const results = await Promise.allSettled(
    tabs.map((tab) => orGiveUp(readOpenTab(tab)))
  );

  const added = results.flatMap((result): PanelFiles[] =>
    result.status === 'fulfilled' ? [result.value] : []
  );

  const [missed, ...others] = tabs.filter(
    (_tab, index) => results[index]?.status === 'rejected'
  );

  if (!missed) {
    return { added };
  }

  return {
    added,
    problem:
      others.length === 0
        ? `Couldn’t read “${missed.title}”. Open it and try again.`
        : `Couldn’t read ${others.length + 1} of these tabs. Open them and try again.`,
  };
}
