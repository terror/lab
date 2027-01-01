import { keepBadge } from '@/lib/badge';
import { MENU, capture, subjectOf } from '@/lib/capture';
import { searchFromAddressBar } from '@/lib/omnibox';
import { openFromToolbar, openPanel } from '@/lib/panel';
import { disconnect } from '@/lib/server';
import { browser } from 'wxt/browser';
import { defineBackground } from 'wxt/utils/define-background';

const ANOTHER_LAB = 'another-lab';

export default defineBackground(() => {
  keepBadge();
  openFromToolbar();
  searchFromAddressBar();

  browser.runtime.onInstalled.addListener(() => {
    for (const { kind, title } of MENU) {
      browser.contextMenus.create({
        contexts: [kind],
        documentUrlPatterns: ['http://*/*', 'https://*/*'],
        id: kind,
        title,
      });
    }

    browser.contextMenus.create({
      contexts: ['action'],
      id: ANOTHER_LAB,
      title: 'Use another Lab…',
    });
  });

  browser.contextMenus.onClicked.addListener((info, tab) => {
    if (!tab) {
      return;
    }

    void openPanel(tab.windowId);

    if (info.menuItemId === ANOTHER_LAB) {
      void disconnect();
    }

    const subject = subjectOf(info);

    if (subject) {
      void capture(subject, tab);
    }
  });

  browser.commands.onCommand.addListener((_command, tab) => {
    if (tab) {
      void openPanel(tab.windowId);
      void capture({ kind: 'page' }, tab);
    }
  });
});
