import { openFromToolbar, openPanel } from '@/lib/panel';
import { disconnect } from '@/lib/server';
import { browser } from 'wxt/browser';
import { defineBackground } from 'wxt/utils/define-background';

const ANOTHER_LAB = 'another-lab';

export default defineBackground(() => {
  openFromToolbar();

  browser.runtime.onInstalled.addListener(() => {
    browser.contextMenus.create({
      contexts: ['action'],
      id: ANOTHER_LAB,
      title: 'Use another Lab…',
    });
  });

  browser.contextMenus.onClicked.addListener(({ menuItemId }, tab) => {
    if (menuItemId === ANOTHER_LAB && tab) {
      void openPanel(tab.windowId);
      void disconnect();
    }
  });
});
