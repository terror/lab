import type { PhoneMessage } from '@lab/client/phone';
import type { RouterHistory } from '@tanstack/react-router';
import { useEffect } from 'react';

type NativeEvents = {
  'lab:command': CustomEvent<string>;
  'lab:notification': CustomEvent<string>;
  'lab:signed-in': CustomEvent<string>;
};

declare global {
  interface Window {
    ReactNativeWebView?: { postMessage: (message: string) => void };
    labDesktop?: {
      invoke: (
        command: string,
        args?: Record<string, unknown>
      ) => Promise<unknown>;
    };
  }

  interface WindowEventMap extends NativeEvents {}
}

export function inDesktopApp() {
  return window.labDesktop !== undefined;
}

export function inPhoneApp() {
  return window.ReactNativeWebView !== undefined;
}

export function tellPhone(message: PhoneMessage) {
  window.ReactNativeWebView?.postMessage(JSON.stringify(message));
}

export function usePhoneTitle(title: string) {
  useEffect(() => tellPhone({ title, type: 'title' }), [title]);
}

function samePage(from: string, to: string) {
  if (from === '/') {
    return to === '/' || to.startsWith('/c/');
  }

  return from === to && to !== '/settings';
}

export function openPagesOnPhone(router: {
  history: RouterHistory;
  load: () => Promise<void>;
}) {
  return router.history.block({
    blockerFn: ({ action, currentLocation, nextLocation }) => {
      if (
        action !== 'PUSH' ||
        samePage(currentLocation.pathname, nextLocation.pathname)
      ) {
        return false;
      }

      tellPhone({ path: nextLocation.href, type: 'open' });

      void router.load();

      return true;
    },
    enableBeforeUnload: false,
  });
}

export function onNative(
  type: keyof NativeEvents,
  listener: (detail: string) => void
) {
  const handle = ({ detail }: CustomEvent<string>) => listener(detail);

  window.addEventListener(type, handle);

  return () => window.removeEventListener(type, handle);
}
