import { browser } from 'wxt/browser';

type Sidebar = { open: () => Promise<void>; toggle: () => Promise<void> };

const { sidebarAction } = browser as unknown as { sidebarAction: Sidebar };

export function openPanel(windowId: number) {
  return import.meta.env.FIREFOX
    ? sidebarAction.open()
    : browser.sidePanel.open({ windowId });
}

export function openFromToolbar() {
  if (import.meta.env.FIREFOX) {
    browser.action.onClicked.addListener(() => void sidebarAction.toggle());
  } else {
    void browser.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });
  }
}
