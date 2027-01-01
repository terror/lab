import { conversationTitle } from '@lab/protocol/chats';
import { browser } from 'wxt/browser';
import { z } from 'zod';

import { ask } from './api';
import { connectedServer } from './server';

const SUGGESTIONS = 6;

const searchSchema = z.object({
  chats: z.array(z.object({ id: z.number(), title: z.string().nullable() })),
});

const ENTITIES: Record<string, string> = {
  '"': '&quot;',
  '&': '&amp;',
  "'": '&apos;',
  '<': '&lt;',
  '>': '&gt;',
};

function plain(text: string) {
  return import.meta.env.FIREFOX
    ? text
    : text.replaceAll(/["&'<>]/g, (character) => ENTITIES[character] ?? '');
}

export async function suggest(typed: string) {
  const words = typed.trim();

  const found = words
    ? await ask(`/search?${new URLSearchParams({ q: words })}`, searchSchema)
    : undefined;

  return (found?.data.chats ?? [])
    .slice(0, SUGGESTIONS)
    .map(({ id, title }) => ({
      content: `${found?.server}/c/${id}`,
      description: plain(conversationTitle(title)),
    }));
}

export async function addressFor(entered: string) {
  const server = await connectedServer();

  if (server === undefined) {
    return undefined;
  }

  if (entered.startsWith(`${server}/c/`)) {
    return entered;
  }

  const [best] = await suggest(entered);

  return best?.content ?? `${server}/`;
}

export function searchFromAddressBar() {
  void browser.omnibox.setDefaultSuggestion({
    description: 'Search your chats in Lab',
  });

  browser.omnibox.onInputChanged.addListener((typed, show) => {
    void suggest(typed).then(show);
  });

  browser.omnibox.onInputEntered.addListener((entered, disposition) => {
    void addressFor(entered).then((url) => {
      if (url === undefined) {
        return undefined;
      }

      return disposition === 'currentTab'
        ? browser.tabs.update({ url })
        : browser.tabs.create({
            active: disposition === 'newForegroundTab',
            url,
          });
    });
  });
}
